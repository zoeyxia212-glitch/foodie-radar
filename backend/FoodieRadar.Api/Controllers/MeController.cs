using FoodieRadar.Api.Data;
using FoodieRadar.Api.Dtos;
using FoodieRadar.Api.Models;
using FoodieRadar.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FoodieRadar.Api.Controllers;

[ApiController]
[Route("api/me")]
[Authorize]
public class MeController(AppDbContext db) : ControllerBase
{
    /// <summary>The user's taste profile, built from their own reviews and lists (like Beli's "Taste Profile").</summary>
    [HttpGet("taste-profile")]
    public async Task<ActionResult<TasteProfileDto>> TasteProfile()
    {
        var userId = User.UserId();
        if (userId is null) return Unauthorized();

        var reviews = await db.Reviews.AsNoTracking()
            .Include(v => v.Restaurant)
            .Where(v => v.UserId == userId)
            .ToListAsync();

        var lists = await db.SavedRestaurants
            .Where(s => s.UserId == userId)
            .GroupBy(s => s.List)
            .Select(g => new { List = g.Key, Count = g.Count() })
            .ToListAsync();

        static List<TagCountDto> Top(IEnumerable<string> items, int take) =>
            items.Where(i => !string.IsNullOrWhiteSpace(i))
                .GroupBy(i => i.Trim(), StringComparer.OrdinalIgnoreCase)
                .Select(g => new TagCountDto(g.Key, g.Count()))
                .OrderByDescending(t => t.Count).ThenBy(t => t.Name)
                .Take(take)
                .ToList();

        var spice = reviews.Where(v => v.SpiceRating.HasValue).Select(v => v.SpiceRating!.Value).ToList();

        return new TasteProfileDto(
            reviews.Count,
            reviews.Count == 0 ? null : Math.Round(reviews.Average(v => v.Rating), 1),
            spice.Count == 0 ? null : Math.Round(spice.Average(), 1),
            Top(reviews.SelectMany(v => v.Tastes), 6),
            // Cuisines of places rated 4+, i.e. what they actually like
            Top(reviews.Where(v => v.Rating >= 4 && v.Restaurant is not null)
                .Select(v => CuisineCatalog.Find(v.Restaurant!.Cuisine)?.Name ?? v.Restaurant!.Cuisine), 5),
            Top(reviews.SelectMany(v => v.RecommendedDishes), 6),
            lists.FirstOrDefault(l => l.List == SavedLists.Want)?.Count ?? 0,
            lists.FirstOrDefault(l => l.List == SavedLists.Been)?.Count ?? 0);
    }
}
