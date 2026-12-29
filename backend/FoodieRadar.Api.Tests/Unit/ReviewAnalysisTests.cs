using FoodieRadar.Api.Models;
using FoodieRadar.Api.Services;

namespace FoodieRadar.Api.Tests.Unit;

public class SentimentTests
{
    [Theory]
    [InlineData("The laksa was delicious", 1)]
    [InlineData("Staff were rude and we waited 20 mins", -2)]
    [InlineData("The broth was not good", -1)]
    [InlineData("Way too spicy for me", -1)]
    [InlineData("We sat by the window", 0)]
    public void Scores_sentences(string sentence, int expected) =>
        Assert.Equal(expected, Sentiment.Score(sentence));

    [Fact]
    public void Splits_english_and_chinese_sentences()
    {
        Assert.Equal(3, Sentiment.Sentences("Great food. Slow service! 环境不错。").Count());
    }
}

public class AspectAnalyzerTests
{
    [Fact]
    public void Separates_food_from_service()
    {
        var aspects = AspectAnalyzer.FromText("The beef noodles were amazing. Staff were rude and we waited ages.");

        Assert.Equal(4, aspects["food"]);
        Assert.Equal(1, aspects["service"]);
        Assert.False(aspects.ContainsKey("ambience"));
    }

    [Fact]
    public void Dollar_amounts_count_as_value()
    {
        var aspects = AspectAnalyzer.FromText("Only $16 for a huge bowl");
        Assert.Equal(4, aspects["value"]);
    }

    [Fact]
    public void Reviewer_sub_ratings_win_over_text()
    {
        var review = new Review { Text = "Staff were rude.", ServiceRating = 4, FoodRating = 5 };
        var aspects = AspectAnalyzer.RatingsFor(review);

        Assert.Equal(4, aspects["service"]);
        Assert.Equal(5, aspects["food"]);
    }
}

public class DishRankerTests
{
    [Fact]
    public void Ranks_dishes_from_picks_and_review_text()
    {
        var r = new Restaurant
        {
            Cuisine = "malay",
            Reviews =
            {
                new Review { Text = "Anything", RecommendedDishes = { "Laksa" } },
                new Review { Text = "The laksa was amazing. Roti was oily.", RecommendedDishes = { "Roti" } },
                new Review { Text = "Roti was soggy. The laksa was great." },
            }
        };

        var ranked = DishRanker.Rank(r);

        // Laksa: pick + positive sentence + positive sentence = 3 up
        Assert.Equal("Laksa", ranked[0].Name);
        Assert.Equal(3, ranked[0].Positive);
        // Roti: one pick up, one negative sentence (2nd review's pick takes precedence over its text)
        var roti = ranked.Single(d => d.Name == "Roti");
        Assert.Equal(1, roti.Positive);
        Assert.Equal(1, roti.Negative);
        Assert.Equal(2, roti.Mentions);
    }

    [Fact]
    public void Curated_lists_count_as_one_vote()
    {
        var r = new Restaurant { IsCurated = true, MustOrder = { "Pho" }, Avoid = { "Spring rolls" } };
        var ranked = DishRanker.Rank(r);

        Assert.Equal(new[] { "Pho", "Spring rolls" }, ranked.Select(d => d.Name));
        Assert.Equal(-1, ranked[1].Score);
    }
}

public class TasteMatchTests
{
    private static TasteMatchService.Profile P(Dictionary<int, int> ratings, params string[] tags) =>
        new(ratings, tags.ToHashSet(StringComparer.OrdinalIgnoreCase));

    [Fact]
    public void Identical_ratings_and_tags_are_a_full_match()
    {
        var a = P(new() { [1] = 5, [2] = 2 }, "Mala");
        var b = P(new() { [1] = 5, [2] = 2 }, "mala");
        Assert.Equal(1.0, TasteMatchService.Similarity(a, b));
    }

    [Fact]
    public void Opposite_ratings_with_no_tags_are_no_match()
    {
        var a = P(new() { [1] = 5 });
        var b = P(new() { [1] = 1 });
        Assert.Equal(0.0, TasteMatchService.Similarity(a, b));
    }

    [Fact]
    public void Nothing_in_common_is_unknown()
    {
        var a = P(new() { [1] = 5 });
        var b = P(new() { [2] = 5 });
        Assert.Null(TasteMatchService.Similarity(a, b));
    }
}
