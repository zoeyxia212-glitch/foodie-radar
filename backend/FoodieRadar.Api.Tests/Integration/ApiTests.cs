using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FoodieRadar.Api.Data;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;

namespace FoodieRadar.Api.Tests.Integration;

/// <summary>
/// Boots the real API in memory against a throwaway SQLite file seeded with the demo data.
/// </summary>
public class ApiFactory : WebApplicationFactory<Program>
{
    private readonly string _dbPath = Path.Combine(Path.GetTempPath(), $"foodie-test-{Guid.NewGuid():N}.db");

    public ApiFactory()
    {
        // Read by WebApplication.CreateBuilder, so set before the host starts.
        Environment.SetEnvironmentVariable("ConnectionStrings__Default", $"Data Source={_dbPath}");
        Environment.SetEnvironmentVariable("Database__Provider", "Sqlite");
        Environment.SetEnvironmentVariable("SeedDemoData", "true");
        Environment.SetEnvironmentVariable("Jwt__Key", "integration-test-key-0123456789-abcdefghij");
        // Every test request comes from the same IP; don't let the per-IP limits kick in.
        Environment.SetEnvironmentVariable("RateLimits__AuthPerMinute", "1000");
        Environment.SetEnvironmentVariable("RateLimits__WritesPerMinute", "1000");
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        try { File.Delete(_dbPath); } catch (IOException) { /* best effort */ }
    }
}

public class ApiTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private readonly HttpClient _client = factory.CreateClient();

    private static async Task<JsonElement> Json(HttpResponseMessage res) =>
        await res.Content.ReadFromJsonAsync<JsonElement>();

    private async Task<string> RegisterAsync(string origin = "China")
    {
        var email = $"user{Guid.NewGuid():N}@example.com";
        var res = await _client.PostAsJsonAsync("/api/auth/register", new
        {
            email, password = "password123", displayName = "Tester", origin
        });
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        return (await Json(res)).GetProperty("token").GetString()!;
    }

    private async Task<int> FirstRestaurantIdAsync(string cuisine)
    {
        var body = await Json(await _client.GetAsync($"/api/restaurants?cuisines={cuisine}"));
        return body.GetProperty("items")[0].GetProperty("id").GetInt32();
    }

    private HttpRequestMessage Authed(HttpMethod method, string url, string token, object? body = null)
    {
        var req = new HttpRequestMessage(method, url);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body is not null) req.Content = JsonContent.Create(body);
        return req;
    }

    [Fact]
    public async Task Health_endpoint_is_up()
    {
        var res = await _client.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
    }

    [Fact]
    public async Task Meta_returns_filter_options()
    {
        var body = await Json(await _client.GetAsync("/api/meta"));
        Assert.True(body.GetProperty("cuisines").GetArrayLength() > 0);
        Assert.Contains("Mala", body.GetProperty("tastes").EnumerateArray().Select(t => t.GetString()));
    }

    [Fact]
    public async Task List_returns_seeded_restaurants_with_paging()
    {
        var body = await Json(await _client.GetAsync("/api/restaurants?pageSize=3"));
        Assert.True(body.GetProperty("total").GetInt32() >= 8);
        Assert.Equal(3, body.GetProperty("items").GetArrayLength());
    }

    [Fact]
    public async Task Cuisine_filter_only_returns_that_cuisine()
    {
        var body = await Json(await _client.GetAsync("/api/restaurants?cuisines=sichuan"));
        var items = body.GetProperty("items").EnumerateArray().ToList();
        Assert.NotEmpty(items);
        Assert.All(items, i => Assert.Equal("sichuan", i.GetProperty("cuisine").GetString()));
    }

    [Fact]
    public async Task Map_returns_matching_restaurants_that_have_coordinates()
    {
        // Seeded restaurants have no coordinates, so place one on the map first.
        var id = await FirstRestaurantIdAsync("japan");
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var restaurant = db.Restaurants.Single(r => r.Id == id);
            restaurant.Latitude = -36.87;
            restaurant.Longitude = 174.77;
            db.SaveChanges();
        }

        var japanese = (await Json(await _client.GetAsync("/api/restaurants/map?cuisines=japan"))).EnumerateArray().ToList();
        var pin = Assert.Single(japanese);
        Assert.Equal(id, pin.GetProperty("id").GetInt32());
        Assert.Equal(-36.87, pin.GetProperty("latitude").GetDouble(), 5);

        var korean = await Json(await _client.GetAsync("/api/restaurants/map?cuisines=korea"));
        Assert.Equal(0, korean.GetArrayLength());
    }

    [Theory]
    [InlineData("/api/restaurants?savedOnly=true")]
    [InlineData("/api/restaurants/map?beenOnly=true")]
    public async Task Personal_list_filters_require_login(string url)
    {
        var res = await _client.GetAsync(url);
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Unknown_restaurant_is_404()
    {
        var res = await _client.GetAsync("/api/restaurants/999999");
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
    }

    [Fact]
    public async Task Posting_a_review_requires_login()
    {
        var id = await FirstRestaurantIdAsync("thai");
        var res = await _client.PostAsJsonAsync($"/api/restaurants/{id}/reviews", new { rating = 5, text = "Great food here" });
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task Register_rejects_short_password()
    {
        var res = await _client.PostAsJsonAsync("/api/auth/register", new
        {
            email = "short@example.com", password = "123", displayName = "X", origin = "China"
        });
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Logged_in_user_can_review_once_and_cannot_vote_on_own_review()
    {
        var token = await RegisterAsync(origin: "Vietnam");
        var id = await FirstRestaurantIdAsync("vietnam");

        // First review: created, uses the profile origin, counts as native for Vietnamese
        var first = await _client.SendAsync(Authed(HttpMethod.Post, $"/api/restaurants/{id}/reviews", token, new
        {
            rating = 5, text = "Rich broth and fresh herbs", recommendedDishes = new[] { "Banh mi" }, spiceRating = 1
        }));
        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        var review = await Json(first);
        Assert.Equal("Vietnam", review.GetProperty("reviewerOrigin").GetString());
        Assert.True(review.GetProperty("isNative").GetBoolean());
        Assert.True(review.GetProperty("isMine").GetBoolean());

        // Second review on the same restaurant: rejected
        var second = await _client.SendAsync(Authed(HttpMethod.Post, $"/api/restaurants/{id}/reviews", token, new
        {
            rating = 4, text = "Trying to review twice"
        }));
        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);

        // Voting on your own review: rejected
        var reviewId = review.GetProperty("id").GetInt32();
        var vote = await _client.SendAsync(Authed(HttpMethod.Post, $"/api/reviews/{reviewId}/helpful", token));
        Assert.Equal(HttpStatusCode.BadRequest, vote.StatusCode);
    }

    [Fact]
    public async Task Helpful_vote_counts_once_per_user()
    {
        var author = await RegisterAsync();
        var voter = await RegisterAsync();
        var id = await FirstRestaurantIdAsync("korea");

        var created = await _client.SendAsync(Authed(HttpMethod.Post, $"/api/restaurants/{id}/reviews", author, new
        {
            rating = 4, text = "Army stew was excellent"
        }));
        var reviewId = (await Json(created)).GetProperty("id").GetInt32();

        var v1 = await Json(await _client.SendAsync(Authed(HttpMethod.Post, $"/api/reviews/{reviewId}/helpful", voter)));
        var v2 = await Json(await _client.SendAsync(Authed(HttpMethod.Post, $"/api/reviews/{reviewId}/helpful", voter)));

        Assert.Equal(1, v1.GetProperty("helpfulCount").GetInt32());
        Assert.Equal(1, v2.GetProperty("helpfulCount").GetInt32());
    }

    [Fact]
    public async Task Invalid_review_input_is_rejected()
    {
        var token = await RegisterAsync();
        var id = await FirstRestaurantIdAsync("malay");

        var res = await _client.SendAsync(Authed(HttpMethod.Post, $"/api/restaurants/{id}/reviews", token, new
        {
            rating = 9, text = "ok", spiceRating = 7
        }));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Occasion_filter_and_meta_occasions()
    {
        var meta = await Json(await _client.GetAsync("/api/meta"));
        Assert.Contains("Date night", meta.GetProperty("occasions").EnumerateArray().Select(t => t.GetString()));

        var body = await Json(await _client.GetAsync("/api/restaurants?occasions=Date%20night"));
        var items = body.GetProperty("items").EnumerateArray().ToList();
        Assert.NotEmpty(items);
        Assert.All(items, i => Assert.Contains("Date night",
            i.GetProperty("occasions").EnumerateArray().Select(o => o.GetString())));
    }

    [Fact]
    public async Task List_includes_average_rating_per_source()
    {
        var body = await Json(await _client.GetAsync("/api/restaurants?cuisines=sichuan&hasReviews=true"));
        var first = body.GetProperty("items")[0];
        var ratings = first.GetProperty("sourceRatings").EnumerateObject().ToList();
        Assert.NotEmpty(ratings);
        Assert.All(ratings, kv => Assert.InRange(kv.Value.GetDouble(), 1, 5));
    }

    [Fact]
    public async Task Review_with_unknown_occasion_is_rejected()
    {
        var token = await RegisterAsync();
        var id = await FirstRestaurantIdAsync("canton");

        var res = await _client.SendAsync(Authed(HttpMethod.Post, $"/api/restaurants/{id}/reviews", token, new
        {
            rating = 4, text = "Good milk tea here", occasions = new[] { "Not a real tag" }
        }));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task Saved_list_add_filter_and_remove()
    {
        // Anonymous users can't use the saved list
        Assert.Equal(HttpStatusCode.Unauthorized, (await _client.GetAsync("/api/me/saved")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _client.GetAsync("/api/restaurants?savedOnly=true")).StatusCode);

        var token = await RegisterAsync();
        var id = await FirstRestaurantIdAsync("japan");

        // Saving twice is fine and keeps one entry
        Assert.Equal(HttpStatusCode.NoContent, (await _client.SendAsync(Authed(HttpMethod.Put, $"/api/me/saved/{id}", token))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await _client.SendAsync(Authed(HttpMethod.Put, $"/api/me/saved/{id}", token))).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.SendAsync(Authed(HttpMethod.Put, "/api/me/saved/999999", token))).StatusCode);

        var ids = await Json(await _client.SendAsync(Authed(HttpMethod.Get, "/api/me/saved", token)));
        Assert.Equal(new[] { id }, ids.GetProperty("want").EnumerateArray().Select(x => x.GetInt32()));

        var saved = await Json(await _client.SendAsync(Authed(HttpMethod.Get, "/api/restaurants?savedOnly=true", token)));
        Assert.Equal(1, saved.GetProperty("total").GetInt32());
        Assert.Equal(id, saved.GetProperty("items")[0].GetProperty("id").GetInt32());

        Assert.Equal(HttpStatusCode.NoContent, (await _client.SendAsync(Authed(HttpMethod.Delete, $"/api/me/saved/{id}", token))).StatusCode);
        var after = await Json(await _client.SendAsync(Authed(HttpMethod.Get, "/api/me/saved", token)));
        Assert.Equal(0, after.GetProperty("want").GetArrayLength());
    }

    [Fact]
    public async Task Marking_been_moves_a_place_off_want_and_filters()
    {
        var token = await RegisterAsync();
        var id = await FirstRestaurantIdAsync("thai");

        await _client.SendAsync(Authed(HttpMethod.Put, $"/api/me/saved/{id}", token));
        Assert.Equal(HttpStatusCode.NoContent,
            (await _client.SendAsync(Authed(HttpMethod.Put, $"/api/me/saved/{id}?list=been", token))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await _client.SendAsync(Authed(HttpMethod.Put, $"/api/me/saved/{id}?list=nope", token))).StatusCode);

        var lists = await Json(await _client.SendAsync(Authed(HttpMethod.Get, "/api/me/saved", token)));
        Assert.Equal(0, lists.GetProperty("want").GetArrayLength());
        Assert.Equal(new[] { id }, lists.GetProperty("been").EnumerateArray().Select(x => x.GetInt32()));

        var been = await Json(await _client.SendAsync(Authed(HttpMethod.Get, "/api/restaurants?beenOnly=true", token)));
        Assert.Equal(1, been.GetProperty("total").GetInt32());
    }

    [Fact]
    public async Task Diet_filter_and_meta_diets()
    {
        var meta = await Json(await _client.GetAsync("/api/meta"));
        Assert.Contains("Halal", meta.GetProperty("diets").EnumerateArray().Select(t => t.GetString()));

        var body = await Json(await _client.GetAsync("/api/restaurants?diets=Halal"));
        var items = body.GetProperty("items").EnumerateArray().ToList();
        Assert.NotEmpty(items);
        Assert.All(items, i => Assert.Contains("Halal", i.GetProperty("diets").EnumerateArray().Select(d => d.GetString())));
    }

    [Fact]
    public async Task Aspect_ratings_separate_food_from_service()
    {
        // Seeded Harbour Cha Chaan Teng: food praised, service complained about.
        var body = await Json(await _client.GetAsync("/api/restaurants?cuisines=canton"));
        var aspects = body.GetProperty("items")[0].GetProperty("aspectRatings");
        var food = aspects.GetProperty("food").GetProperty("average").GetDouble();
        var service = aspects.GetProperty("service").GetProperty("average").GetDouble();
        Assert.True(food > service, $"food {food} should beat service {service}");
    }

    [Fact]
    public async Task Detail_includes_ranked_dishes_and_dish_search_finds_them()
    {
        var id = await FirstRestaurantIdAsync("malay");
        var detail = await Json(await _client.GetAsync($"/api/restaurants/{id}"));
        var dishes = detail.GetProperty("dishes").EnumerateArray().ToList();
        Assert.NotEmpty(dishes);
        Assert.Equal("Curry laksa", dishes[0].GetProperty("name").GetString());

        var search = await Json(await _client.GetAsync("/api/dishes?q=laksa"));
        var hit = search.EnumerateArray().First();
        Assert.Contains("laksa", hit.GetProperty("dish").GetString()!, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(id, hit.GetProperty("restaurantId").GetInt32());
    }

    [Fact]
    public async Task Taste_match_rating_uses_reviewers_like_you()
    {
        var me = await RegisterAsync();
        var twin = await RegisterAsync();
        var sichuan = (await Json(await _client.GetAsync("/api/restaurants?cuisines=sichuan")))
            .GetProperty("items").EnumerateArray().Select(i => i.GetProperty("id").GetInt32()).ToList();

        // Both rate the first Sichuan place the same, so their tastes match.
        foreach (var t in new[] { me, twin })
            await _client.SendAsync(Authed(HttpMethod.Post, $"/api/restaurants/{sichuan[0]}/reviews", t, new
            {
                rating = 5, text = "Proper mala, loved it", tastes = new[] { "Mala" }
            }));

        // The twin also reviews the second place.
        await _client.SendAsync(Authed(HttpMethod.Post, $"/api/restaurants/{sichuan[1]}/reviews", twin, new
        {
            rating = 2, text = "Not as good this time", tastes = new[] { "Mala" }
        }));

        var detail = await Json(await _client.SendAsync(Authed(HttpMethod.Get, $"/api/restaurants/{sichuan[1]}", me)));
        Assert.Equal(2.0, detail.GetProperty("matchRating").GetDouble());
        Assert.Equal(1, detail.GetProperty("matchReviewCount").GetInt32());
        var twinReview = detail.GetProperty("reviews").EnumerateArray().First(r => r.GetProperty("text").GetString() == "Not as good this time");
        Assert.Equal(100, twinReview.GetProperty("tasteMatch").GetInt32());

        var profile = await Json(await _client.SendAsync(Authed(HttpMethod.Get, "/api/me/taste-profile", me)));
        Assert.Equal(1, profile.GetProperty("reviewCount").GetInt32());
        Assert.Equal("Mala", profile.GetProperty("tastes")[0].GetProperty("name").GetString());
    }

    [Fact]
    public async Task Group_merges_members_want_lists()
    {
        var alice = await RegisterAsync();
        var bob = await RegisterAsync();
        var korean = await FirstRestaurantIdAsync("korea");
        var thai = await FirstRestaurantIdAsync("thai");

        await _client.SendAsync(Authed(HttpMethod.Put, $"/api/me/saved/{korean}", alice));
        await _client.SendAsync(Authed(HttpMethod.Put, $"/api/me/saved/{korean}", bob));
        await _client.SendAsync(Authed(HttpMethod.Put, $"/api/me/saved/{thai}", bob));

        var created = await _client.SendAsync(Authed(HttpMethod.Post, "/api/groups", alice, new { name = "Friday dinner" }));
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var code = (await Json(created)).GetProperty("code").GetString()!;

        // Not a member yet: can't see it
        Assert.Equal(HttpStatusCode.NotFound, (await _client.SendAsync(Authed(HttpMethod.Get, $"/api/groups/{code}", bob))).StatusCode);

        var joined = await Json(await _client.SendAsync(Authed(HttpMethod.Post, $"/api/groups/{code.ToLowerInvariant()}/join", bob)));
        Assert.Equal(2, joined.GetProperty("members").GetArrayLength());

        var picks = joined.GetProperty("picks").EnumerateArray().ToList();
        Assert.Equal(korean, picks[0].GetProperty("restaurant").GetProperty("id").GetInt32());
        Assert.Equal(2, picks[0].GetProperty("votes").GetInt32());
        Assert.Equal(1, picks[1].GetProperty("votes").GetInt32());

        Assert.Equal(HttpStatusCode.NoContent,
            (await _client.SendAsync(Authed(HttpMethod.Delete, $"/api/groups/{code}/members/me", bob))).StatusCode);
        var mine = await Json(await _client.SendAsync(Authed(HttpMethod.Get, "/api/groups", bob)));
        Assert.Equal(0, mine.GetArrayLength());
    }
}
