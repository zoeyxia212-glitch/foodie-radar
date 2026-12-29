using System.Security.Cryptography;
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
/// "Where should we eat?" for a group of friends. One person creates a group and shares the code;
/// everyone's "want to try" lists are merged and ranked by how many members want each place.
/// </summary>
[ApiController]
[Route("api/groups")]
[Authorize]
public class GroupsController(AppDbContext db) : ControllerBase
{
    // No 0/O/1/I so codes are easy to read out loud.
    private const string CodeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private const int CodeLength = 6;
    private const int MaxMembers = 20;

    /// <summary>Groups the user belongs to.</summary>
    [HttpGet]
    public async Task<ActionResult<List<GroupSummaryDto>>> Mine()
    {
        var userId = User.UserId();
        if (userId is null) return Unauthorized();

        return await db.Groups
            .Where(g => g.Members.Any(m => m.UserId == userId))
            .OrderByDescending(g => g.CreatedAt)
            .Select(g => new GroupSummaryDto(g.Code, g.Name, g.Members.Count, g.OwnerId == userId))
            .ToListAsync();
    }

    [HttpPost]
    [EnableRateLimiting("writes")]
    public async Task<ActionResult<GroupDto>> Create(CreateGroupRequest req)
    {
        var userId = User.UserId();
        if (userId is null) return Unauthorized();

        var name = (req.Name ?? "").Trim();
        if (name.Length is 0 or > 50)
            return ValidationProblem(new ValidationProblemDetails(new Dictionary<string, string[]>
            {
                ["name"] = new[] { "Group name must be 1-50 characters" }
            }));

        string code;
        do code = RandomCode();
        while (await db.Groups.AnyAsync(g => g.Code == code));

        var group = new DiningGroup { Code = code, Name = name, OwnerId = userId.Value };
        group.Members.Add(new GroupMember { UserId = userId.Value });
        db.Groups.Add(group);
        await db.SaveChangesAsync();

        return CreatedAtAction(nameof(Get), new { code }, await BuildAsync(code, userId.Value));
    }

    [HttpPost("{code}/join")]
    [EnableRateLimiting("writes")]
    public async Task<ActionResult<GroupDto>> Join(string code)
    {
        var userId = User.UserId();
        if (userId is null) return Unauthorized();

        code = code.Trim().ToUpperInvariant();
        var group = await db.Groups.Include(g => g.Members).FirstOrDefaultAsync(g => g.Code == code);
        if (group is null) return NotFound(new { message = "No group with that code" });

        if (group.Members.All(m => m.UserId != userId))
        {
            if (group.Members.Count >= MaxMembers)
                return BadRequest(new { message = $"Groups are limited to {MaxMembers} people" });
            group.Members.Add(new GroupMember { UserId = userId.Value });
            await db.SaveChangesAsync();
        }

        return await BuildAsync(code, userId.Value);
    }

    /// <summary>Members and ranked picks. Only members can see a group.</summary>
    [HttpGet("{code}")]
    public async Task<ActionResult<GroupDto>> Get(string code)
    {
        var userId = User.UserId();
        if (userId is null) return Unauthorized();

        code = code.Trim().ToUpperInvariant();
        var isMember = await db.Groups.AnyAsync(g => g.Code == code && g.Members.Any(m => m.UserId == userId));
        if (!isMember) return NotFound();

        return await BuildAsync(code, userId.Value);
    }

    /// <summary>Leave a group. The group is deleted when the last member leaves.</summary>
    [HttpDelete("{code}/members/me")]
    [EnableRateLimiting("writes")]
    public async Task<IActionResult> Leave(string code)
    {
        var userId = User.UserId();
        if (userId is null) return Unauthorized();

        code = code.Trim().ToUpperInvariant();
        var group = await db.Groups.Include(g => g.Members).FirstOrDefaultAsync(g => g.Code == code);
        var member = group?.Members.FirstOrDefault(m => m.UserId == userId);
        if (group is null || member is null) return NotFound();

        group.Members.Remove(member);
        if (group.Members.Count == 0) db.Groups.Remove(group);
        else if (group.OwnerId == userId) group.OwnerId = group.Members[0].UserId;
        await db.SaveChangesAsync();
        return NoContent();
    }

    private async Task<GroupDto> BuildAsync(string code, int userId)
    {
        var group = await db.Groups.AsNoTracking()
            .Include(g => g.Members).ThenInclude(m => m.User)
            .FirstAsync(g => g.Code == code);

        var memberIds = group.Members.Select(m => m.UserId).ToList();
        var names = group.Members.ToDictionary(m => m.UserId, m => m.User?.DisplayName ?? "Someone");

        var saved = await db.SavedRestaurants.AsNoTracking()
            .Where(s => memberIds.Contains(s.UserId))
            .ToListAsync();

        var wantedIds = saved.Where(s => s.List == SavedLists.Want).Select(s => s.RestaurantId).Distinct().ToList();
        var restaurants = await db.Restaurants.AsNoTracking()
            .Include(r => r.Reviews)
            .Where(r => wantedIds.Contains(r.Id))
            .ToListAsync();

        List<string> Who(int restaurantId, string list) => saved
            .Where(s => s.RestaurantId == restaurantId && s.List == list)
            .Select(s => names.GetValueOrDefault(s.UserId, "Someone"))
            .OrderBy(n => n)
            .ToList();

        var picks = restaurants
            .Select(r => new GroupPickDto(Mapper.ToSummary(r), Who(r.Id, SavedLists.Want).Count,
                Who(r.Id, SavedLists.Want), Who(r.Id, SavedLists.Been)))
            .OrderByDescending(p => p.Votes)
            .ThenByDescending(p => p.Restaurant.OverallRating ?? 0)
            .Take(30)
            .ToList();

        return new GroupDto(
            group.Code,
            group.Name,
            group.OwnerId == userId,
            group.Members
                .OrderBy(m => m.JoinedAt)
                .Select(m => new GroupMemberDto(m.UserId, names[m.UserId], m.User?.Origin ?? ""))
                .ToList(),
            picks);
    }

    private static string RandomCode() =>
        new(Enumerable.Range(0, CodeLength)
            .Select(_ => CodeAlphabet[RandomNumberGenerator.GetInt32(CodeAlphabet.Length)])
            .ToArray());
}
