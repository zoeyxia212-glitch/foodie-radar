using FoodieRadar.Api.Models;

namespace FoodieRadar.Api.Dtos;

public class RestaurantQuery
{
    public string[]? Cuisines { get; set; }
    public string[]? Tastes { get; set; }
    public string[]? Areas { get; set; }

    /// <summary>"Good for" tags; a restaurant must have all of them.</summary>
    public string[]? Occasions { get; set; }

    /// <summary>Dietary options; a restaurant must cater for all of them.</summary>
    public string[]? Diets { get; set; }

    /// <summary>Only the logged-in user's "want to try" list. Requires a token.</summary>
    public bool SavedOnly { get; set; }

    /// <summary>Only the logged-in user's "been there" list. Requires a token.</summary>
    public bool BeenOnly { get; set; }
    public int MinSpice { get; set; }

    /// <summary>Only return restaurants that have at least one native reviewer.</summary>
    public bool NativeOnly { get; set; }
    public string? Q { get; set; }

    /// <summary>"native" (default), "overall" or "reviews"</summary>
    public string? Sort { get; set; }

    /// <summary>Only return restaurants with at least one review.</summary>
    public bool HasReviews { get; set; }

    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 24;

    /// <summary>User location, required for sort=distance.</summary>
    public double? Lat { get; set; }
    public double? Lon { get; set; }
}

public record RegisterRequest(string? Email, string? Password, string? DisplayName, string? Origin);
public record LoginRequest(string? Email, string? Password);
public record UserDto(int Id, string DisplayName, string Origin, string Email);
public record AuthResponse(string Token, UserDto User);

public record PagedResult<T>(List<T> Items, int Total, int Page, int PageSize);

/// <summary>Just enough to draw a map marker and its popup.</summary>
public record MapPinDto(
    int Id,
    string Name,
    string Flag,
    string CuisineName,
    string Area,
    string Suburb,
    double Latitude,
    double Longitude,
    double? DistanceKm,
    double? NativeRating,
    double? OverallRating,
    int ReviewCount);

public record RestaurantSummaryDto(
    int Id,
    string Name,
    string EnglishName,
    string Cuisine,
    string CuisineName,
    string Flag,
    string OriginLabel,
    string Area,
    string Suburb,
    int PriceLevel,
    int SpiceLevel,
    List<string> Tastes,
    List<string> MustOrder,
    List<string> Avoid,
    string Summary,
    double? OverallRating,
    double? NativeRating,
    int ReviewCount,
    int NativeReviewCount,
    Dictionary<string, int> SourceCounts,
    bool IsDemo,
    double? Latitude,
    double? Longitude,
    double? DistanceKm,
    List<string> Occasions,
    // Average rating per review source, e.g. { "Google": 3.8, "Reddit": 4.5 }
    Dictionary<string, double> SourceRatings,
    List<string> Diets,
    // Food / service / ambience / value, from sub-ratings or estimated from review text
    Dictionary<string, AspectScoreDto> AspectRatings);

public record AspectScoreDto(double Average, int Count);

public record DishScoreDto(string Name, int Score, int Positive, int Negative, int Mentions);

/// <summary>One dish at one restaurant, for the cross-restaurant dish search.</summary>
public record DishResultDto(
    string Dish,
    int Score,
    int Positive,
    int Negative,
    int Mentions,
    int RestaurantId,
    string RestaurantName,
    string Suburb,
    string CuisineName,
    string Flag,
    double? DistanceKm);

public record SavedListsDto(List<int> Want, List<int> Been);

public record TagCountDto(string Name, int Count);

public record TasteProfileDto(
    int ReviewCount,
    double? AverageRating,
    double? AverageSpice,
    List<TagCountDto> Tastes,
    List<TagCountDto> Cuisines,
    List<TagCountDto> FavouriteDishes,
    int WantCount,
    int BeenCount);

public record CreateGroupRequest(string? Name);
public record GroupMemberDto(int Id, string DisplayName, string Origin);
public record GroupPickDto(RestaurantSummaryDto Restaurant, int Votes, List<string> WantedBy, List<string> BeenBy);
public record GroupSummaryDto(string Code, string Name, int MemberCount, bool IsOwner);
public record GroupDto(string Code, string Name, bool IsOwner, List<GroupMemberDto> Members, List<GroupPickDto> Picks);

public record ReviewDto(
    int Id,
    string Source,
    string Author,
    string ReviewerOrigin,
    bool IsNative,
    int Rating,
    string Text,
    List<string> Highlights,
    List<string> RecommendedDishes,
    List<string> AvoidDishes,
    List<string> Tastes,
    int? SpiceRating,
    int? PriceLevel,
    int HelpfulCount,
    bool VotedByMe,
    bool IsMine,
    DateTime CreatedAt,
    List<string> Occasions,
    List<string> Diets,
    int? FoodRating,
    int? ServiceRating,
    int? AmbienceRating,
    int? ValueRating,
    // 0-100 taste similarity to the logged-in user; null when unknown
    int? TasteMatch);

public record RestaurantDetailDto(
    RestaurantSummaryDto Restaurant,
    string AiVerdict,
    string Address,
    string? Website,
    string? Phone,
    string? OpeningHours,
    string? OsmUrl,
    List<ReviewDto> Reviews,
    List<DishScoreDto> Dishes,
    // Rating from reviewers whose taste matches the logged-in user's; null when not enough data
    double? MatchRating,
    int MatchReviewCount);

/// <summary>Author and origin come from the logged-in user's profile.</summary>
public record CreateReviewRequest(
    int Rating,
    string Text,
    List<string>? RecommendedDishes = null,
    List<string>? AvoidDishes = null,
    List<string>? Tastes = null,
    int? SpiceRating = null,
    int? PriceLevel = null,
    List<string>? Occasions = null,
    List<string>? Diets = null,
    int? FoodRating = null,
    int? ServiceRating = null,
    int? AmbienceRating = null,
    int? ValueRating = null);

public record MetaDto(
    IEnumerable<CuisineInfo> Cuisines,
    IEnumerable<string> Tastes,
    IEnumerable<string> Areas,
    IEnumerable<string> Origins,
    IEnumerable<string> Occasions,
    IEnumerable<string> Diets);
