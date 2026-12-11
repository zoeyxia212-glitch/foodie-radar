using FoodieRadar.Api.Data;
using FoodieRadar.Api.Models;
using FoodieRadar.Api.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;

namespace FoodieRadar.Api.Controllers;

/// <summary>
/// The logged-in user's "want to try" list (like Beli's saved list).
/// Use GET /api/restaurants?savedOnly=true to list the full restaurant cards.
/// </summary>
[ApiController]
[Route("api/me/saved")]
[Authorize]
public class SavedController(AppDbContext db) : ControllerBase
{
    /// <summary>Ids of saved restaurants, newest first. Used to show the heart on cards.</summary>
    [HttpGet]
    public async Task<ActionResult<List<int>>> List()
    {
        var userId = User.UserId();
        if (userId is null) return Unauthorized();

        return await db.SavedRestaurants
            .Where(s => s.UserId == userId)
            .OrderByDescending(s => s.CreatedAt)
            .Select(s => s.RestaurantId)
            .ToListAsync();
    }

    /// <summary>Adds a restaurant to the list. Saving twice is fine (idempotent).</summary>
    [HttpPut("{restaurantId:int}")]
    [EnableRateLimiting("writes")]
    public async Task<IActionResult> Save(int restaurantId)
    {
        var userId = User.UserId();
        if (userId is null) return Unauthorized();
        if (!await db.Restaurants.AnyAsync(r => r.Id == restaurantId)) return NotFound();

        var exists = await db.SavedRestaurants.AnyAsync(s => s.UserId == userId && s.RestaurantId == restaurantId);
        if (!exists)
        {
            db.SavedRestaurants.Add(new SavedRestaurant { UserId = userId.Value, RestaurantId = restaurantId });
            await db.SaveChangesAsync();
        }
        return NoContent();
    }

    /// <summary>Removes a restaurant from the list. Removing one that isn't saved is fine.</summary>
    [HttpDelete("{restaurantId:int}")]
    [EnableRateLimiting("writes")]
    public async Task<IActionResult> Unsave(int restaurantId)
    {
        var userId = User.UserId();
        if (userId is null) return Unauthorized();

        var saved = await db.SavedRestaurants.FindAsync(userId.Value, restaurantId);
        if (saved is not null)
        {
            db.SavedRestaurants.Remove(saved);
            await db.SaveChangesAsync();
        }
        return NoContent();
    }
}
