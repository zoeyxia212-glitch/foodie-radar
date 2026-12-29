using FoodieRadar.Api.Data;
using FoodieRadar.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace FoodieRadar.Api.Services;

/// <summary>
/// "Reviewers like you": how similar two on-site users' tastes are, from the restaurants
/// they both rated and the taste tags they pick. Used to weight reviews in a personal score.
/// </summary>
public class TasteMatchService(AppDbContext db)
{
    /// <summary>Reviewers at or above this similarity count towards the "for you" rating.</summary>
    public const double Threshold = 0.6;

    /// <param name="Ratings">Restaurant id → rating (1-5)</param>
    /// <param name="Tags">Every taste tag the user has picked</param>
    public record Profile(IReadOnlyDictionary<int, int> Ratings, IReadOnlySet<string> Tags);

    /// <summary>
    /// 0-1 similarity, or null when there's nothing to compare. Rating agreement on shared
    /// restaurants (weighted by how many they share) plus taste-tag overlap (Jaccard, weight 1).
    /// </summary>
    public static double? Similarity(Profile a, Profile b)
    {
        double weighted = 0, weights = 0;

        var shared = a.Ratings.Keys.Where(b.Ratings.ContainsKey).ToList();
        if (shared.Count > 0)
        {
            var agreement = 1 - shared.Average(id => Math.Abs(a.Ratings[id] - b.Ratings[id])) / 4.0;
            weighted += agreement * shared.Count;
            weights += shared.Count;
        }

        if (a.Tags.Count > 0 && b.Tags.Count > 0)
        {
            var union = a.Tags.Union(b.Tags, StringComparer.OrdinalIgnoreCase).Count();
            var inter = a.Tags.Intersect(b.Tags, StringComparer.OrdinalIgnoreCase).Count();
            weighted += (double)inter / union;
            weights += 1;
        }

        return weights == 0 ? null : Math.Round(weighted / weights, 2);
    }

    /// <summary>Similarity of <paramref name="userId"/> to each of the other users (missing = unknown).</summary>
    public async Task<Dictionary<int, double>> SimilarToAsync(int userId, IEnumerable<int> otherUserIds)
    {
        var others = otherUserIds.Where(id => id != userId).Distinct().ToList();
        if (others.Count == 0) return new();

        var ids = others.Append(userId).ToList();
        var reviews = await db.Reviews.AsNoTracking()
            .Where(v => v.UserId != null && ids.Contains(v.UserId.Value))
            .ToListAsync();

        var profiles = reviews
            .GroupBy(v => v.UserId!.Value)
            .ToDictionary(g => g.Key, g => ToProfile(g));

        if (!profiles.TryGetValue(userId, out var me)) return new();

        var result = new Dictionary<int, double>();
        foreach (var id in others)
            if (profiles.TryGetValue(id, out var them) && Similarity(me, them) is { } sim)
                result[id] = sim;
        return result;
    }

    public static Profile ToProfile(IEnumerable<Review> reviews)
    {
        var list = reviews.ToList();
        return new Profile(
            list.GroupBy(v => v.RestaurantId).ToDictionary(g => g.Key, g => g.First().Rating),
            list.SelectMany(v => v.Tastes).ToHashSet(StringComparer.OrdinalIgnoreCase));
    }
}
