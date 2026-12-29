using FoodieRadar.Api.Data;
using FoodieRadar.Api.Dtos;
using FoodieRadar.Api.Models;
using FoodieRadar.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace FoodieRadar.Api.Controllers;

/// <summary>
/// Search dishes across all restaurants, e.g. "where's the best laksa near me?".
/// Dish scores come from <see cref="DishRanker"/> (order/skip picks plus review-text sentiment).
/// </summary>
[ApiController]
[Route("api/dishes")]
public class DishesController(AppDbContext db) : ControllerBase
{
    private const int MaxLimit = 100;

    // GET /api/dishes?q=laksa&cuisines=malay&lat=-36.8&lon=174.7&sort=distance&limit=30
    [HttpGet]
    public async Task<ActionResult<List<DishResultDto>>> Search(
        [FromQuery] string? q,
        [FromQuery] string[]? cuisines,
        [FromQuery] double? lat,
        [FromQuery] double? lon,
        [FromQuery] string? sort,
        [FromQuery] int limit = 30)
    {
        IQueryable<Restaurant> query = db.Restaurants.AsNoTracking().Include(r => r.Reviews);
        if (cuisines is { Length: > 0 })
            query = query.Where(r => cuisines.Contains(r.Cuisine));

        var term = q?.Trim() ?? "";
        var results = new List<DishResultDto>();

        foreach (var r in await query.ToListAsync())
        {
            var cuisine = CuisineCatalog.Find(r.Cuisine);
            double? distance = lat is not null && lon is not null && r.Latitude is not null && r.Longitude is not null
                ? Math.Round(Geo.DistanceKm(lat.Value, lon.Value, r.Latitude.Value, r.Longitude.Value), 1)
                : null;

            foreach (var d in DishRanker.Rank(r))
            {
                if (term.Length > 0 && !d.Name.Contains(term, StringComparison.OrdinalIgnoreCase)) continue;
                // Without a search term, only show dishes people actually like.
                if (term.Length == 0 && d.Score <= 0) continue;

                results.Add(new DishResultDto(
                    d.Name, d.Score, d.Positive, d.Negative, d.Mentions,
                    r.Id, r.Name, r.Suburb, cuisine?.Name ?? r.Cuisine, cuisine?.Flag ?? "", distance));
            }
        }

        IEnumerable<DishResultDto> sorted = sort == "distance" && lat is not null && lon is not null
            ? results.OrderBy(d => d.DistanceKm ?? double.MaxValue).ThenByDescending(d => d.Score)
            : results.OrderByDescending(d => d.Score).ThenByDescending(d => d.Mentions).ThenBy(d => d.Dish);

        return sorted.Take(Math.Clamp(limit, 1, MaxLimit)).ToList();
    }
}
