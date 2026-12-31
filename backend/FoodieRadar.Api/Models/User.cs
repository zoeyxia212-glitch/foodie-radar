namespace FoodieRadar.Api.Models;

public class User
{
    public int Id { get; set; }
    public string Email { get; set; } = "";
    public string DisplayName { get; set; } = "";

    /// <summary>Where the user is from. Used as ReviewerOrigin on their reviews.</summary>
    public string Origin { get; set; } = "";

    public string PasswordHash { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public List<Review> Reviews { get; set; } = new();
}

public static class SavedLists
{
    public const string Want = "want";
    public const string Been = "been";
    public static readonly string[] All = { Want, Been };
}

/// <summary>A restaurant on one of the user's lists: "want" (want to try) or "been" (been there).</summary>
public class SavedRestaurant
{
    public int UserId { get; set; }
    public int RestaurantId { get; set; }
    public string List { get; set; } = SavedLists.Want;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>A group of friends picking a restaurant together. Members join with the share code.</summary>
public class DiningGroup
{
    public int Id { get; set; }
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public int OwnerId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public List<GroupMember> Members { get; set; } = new();
}

public class GroupMember
{
    public int GroupId { get; set; }
    public int UserId { get; set; }
    public User? User { get; set; }
    public DateTime JoinedAt { get; set; } = DateTime.UtcNow;
}

/// <summary>One "helpful" vote per user per review.</summary>
public class HelpfulVote
{
    public int UserId { get; set; }
    public int ReviewId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
