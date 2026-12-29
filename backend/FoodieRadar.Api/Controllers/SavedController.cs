using FoodieRadar.Api.Data;
using FoodieRadar.Api.Dtos;
using FoodieRadar.Api.Models;
using FoodieRadar.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace FoodieRadar.Api.Controllers;

/// <summary>
/// The logged-in user's "want to try" and "been there" lists (like Beli).
/// Use GET /api/restaurants?savedOnly=true or ?beenOnly=true for the full restaurant cards.
/// </summary>
[ApiController]
[Route("api/me/saved")]
[Authorize]
public class SavedController(AppDbContext db) : ControllerBase
{
    /// <summary>Restaurant ids on each list, newest first. Used to show the heart / tick on cards.</summary>
    [HttpGet]
    public async Task<ActionResult<SavedListsDto>> List()
    {
        var userId = User.UserId();
        if (userId is null) return Unauthorized();

        var rows = await db.SavedRestaurants
            .Where(s => s.UserId == userId)
            .OrderByDescending(s => s.CreatedAt)
            .Select(s => new { s.RestaurantId, s.List })
            .ToListAsync();

        return new SavedListsDto(
            rows.Where(s => s.List == SavedLists.Want).Select(s => s.RestaurantId).ToList(),
            rows.Where(s => s.List == SavedLists.Been).Select(s => s.RestaurantId).ToList());
    }

    /// <summary>
    /// Adds a restaurant to a list ("want" by default, or "been"). Idempotent.
    /// Marking a place as "been" takes it off "want".
    /// </summary>
    [HttpPut("{restaurantId:int}")]
    [EnableRateLimiting("writes")]
    public async Task<IActionResult> Save(int restaurantId, [FromQuery] string list = SavedLists.Want)
    {
        var userId = User.UserId();
        if (userId is null) return Unauthorized();
        if (!SavedLists.All.Contains(list)) return BadRequest(new { message = "list must be \"want\" or \"been\"" });
        if (!await db.Restaurants.AnyAsync(r => r.Id == restaurantId)) return NotFound();

        var exists = await db.SavedRestaurants.AnyAsync(s =>
            s.UserId == userId && s.RestaurantId == restaurantId && s.List == list);
        if (!exists)
            db.SavedRestaurants.Add(new SavedRestaurant { UserId = userId.Value, RestaurantId = restaurantId, List = list });

        if (list == SavedLists.Been)
        {
            var want = await db.SavedRestaurants.FindAsync(userId.Value, restaurantId, SavedLists.Want);
            if (want is not null) db.SavedRestaurants.Remove(want);
        }

        await db.SaveChangesAsync();
        return NoContent();
    }

    /// <summary>Removes a restaurant from a list. Removing one that isn't there is fine.</summary>
    [HttpDelete("{restaurantId:int}")]
    [EnableRateLimiting("writes")]
    public async Task<IActionResult> Unsave(int restaurantId, [FromQuery] string list = SavedLists.Want)
    {
        var userId = User.UserId();
        if (userId is null) return Unauthorized();
        if (!SavedLists.All.Contains(list)) return BadRequest(new { message = "list must be \"want\" or \"been\"" });

        var saved = await db.SavedRestaurants.FindAsync(userId.Value, restaurantId, list);
        if (saved is not null)
        {
            db.SavedRestaurants.Remove(saved);
            await db.SaveChangesAsync();
        }
        return NoContent();
    }
}
