using System.Text.RegularExpressions;
using FoodieRadar.Api.Models;

namespace FoodieRadar.Api.Services;

/// <summary>
/// Tiny rule-based sentiment scorer for review sentences. Free and fast; good enough to rank
/// dishes and estimate aspect scores. Can be swapped for an ML model later.
/// </summary>
public static class Sentiment
{
    private static readonly HashSet<string> Positive = new(StringComparer.OrdinalIgnoreCase)
    {
        "good", "great", "excellent", "amazing", "awesome", "delicious", "tasty", "yummy", "love", "loved",
        "best", "fresh", "friendly", "fast", "quick", "cosy", "cozy", "clean", "generous", "huge", "authentic",
        "perfect", "incredible", "legit", "silky", "nice", "lovely", "worth", "cheap", "recommend",
        "recommended", "beats", "fantastic", "solid", "crispy", "juicy", "rich", "homemade", "properly",
        "spot", "surprise", "attentive", "helpful", "bargain", "affordable", "must"
    };

    private static readonly HashSet<string> Negative = new(StringComparer.OrdinalIgnoreCase)
    {
        "bad", "terrible", "awful", "horrible", "rude", "slow", "bland", "greasy", "oily", "salty",
        "overpriced", "expensive", "pricey", "dirty", "noisy", "loud", "thin", "average", "meh",
        "disappointing", "disappointed", "worst", "waited", "skip", "avoid", "stale", "soggy", "tiny",
        "cramped", "ok", "okay", "watery", "dry", "tough", "undercooked", "overcooked", "fire"
    };

    private static readonly HashSet<string> Negators = new(StringComparer.OrdinalIgnoreCase)
    {
        "not", "no", "never", "isn't", "wasn't", "aren't", "weren't", "don't", "didn't", "hardly"
    };

    private static readonly char[] SentenceBreaks = { '.', '!', '?', ';', '\n', '。', '！', '？', '；' };

    public static IEnumerable<string> Sentences(string text) =>
        text.Split(SentenceBreaks, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    public static List<string> Words(string sentence) =>
        Regex.Split(sentence.Replace('’', '\'').ToLowerInvariant(), "[^a-z0-9'$]+")
            .Where(w => w.Length > 0)
            .ToList();

    /// <summary>Positive number = positive sentence, negative = negative, 0 = neutral.</summary>
    public static int Score(string sentence)
    {
        var words = Words(sentence);
        var score = 0;
        for (var i = 0; i < words.Count; i++)
        {
            int s;
            if (words[i] == "too" && i + 1 < words.Count && !Positive.Contains(words[i + 1]))
            {
                s = -1;  // "too sweet", "too spicy": always a complaint
                i++;
            }
            else
            {
                s = Positive.Contains(words[i]) ? 1 : Negative.Contains(words[i]) ? -1 : 0;
            }
            if (s == 0) continue;

            var negated = (i > 0 && Negators.Contains(words[i - 1])) || (i > 1 && Negators.Contains(words[i - 2]));
            score += negated ? -s : s;
        }
        return score;
    }

    /// <summary>Turns a summed sentence score into a 1-5 rating.</summary>
    public static int ToRating(int score) => score switch
    {
        >= 2 => 5,
        1 => 4,
        0 => 3,
        -1 => 2,
        _ => 1
    };
}

/// <summary>
/// Splits a review into food / service / ambience / value scores (aspect-based sentiment).
/// Uses the reviewer's sub-ratings when given, otherwise estimates them from the text.
/// </summary>
public static class AspectAnalyzer
{
    private static readonly Dictionary<string, string[]> Keywords = new()
    {
        ["food"] = new[]
        {
            "food", "dish", "dishes", "taste", "tastes", "flavour", "flavor", "broth", "spicy", "salty", "sweet",
            "sour", "chicken", "fish", "beef", "pork", "lamb", "noodle", "noodles", "rice", "soup", "tea", "bun",
            "kimchi", "sashimi", "pho", "laksa", "ramen", "dumpling", "dumplings", "curry", "sambal", "stew",
            "sauce", "menu", "bowl", "base", "roti", "skewers", "bibimbap", "delicious", "tasty", "fresh"
        },
        ["service"] = new[]
        {
            "service", "staff", "waiter", "waitress", "waited", "wait", "rude", "friendly", "served", "server",
            "owner", "queue", "attentive", "booking", "table"
        },
        ["ambience"] = new[]
        {
            "interior", "decor", "atmosphere", "vibe", "noisy", "loud", "cosy", "cozy", "music", "seating",
            "clean", "dirty", "cramped", "spacious", "date", "view"
        },
        ["value"] = new[]
        {
            "price", "prices", "priced", "cheap", "expensive", "overpriced", "pricey", "value", "worth",
            "portion", "portions", "bargain", "affordable"
        },
    };

    /// <summary>Aspect → 1-5 rating for one review. Aspects the review doesn't touch are left out.</summary>
    public static Dictionary<string, int> RatingsFor(Review v, IEnumerable<string>? dishNames = null)
    {
        var fromText = FromText(v.Text, dishNames);
        var result = new Dictionary<string, int>();

        void Put(string aspect, int? given)
        {
            if (given is not null) result[aspect] = given.Value;
            else if (fromText.TryGetValue(aspect, out var est)) result[aspect] = est;
        }

        Put("food", v.FoodRating);
        Put("service", v.ServiceRating);
        Put("ambience", v.AmbienceRating);
        Put("value", v.ValueRating);
        return result;
    }

    /// <summary>Estimates aspect ratings from free text. Neutral mentions are ignored.</summary>
    public static Dictionary<string, int> FromText(string text, IEnumerable<string>? dishNames = null)
    {
        var dishes = (dishNames ?? Enumerable.Empty<string>()).Where(d => d.Length > 0).ToList();
        var sums = new Dictionary<string, int>();

        foreach (var sentence in Sentiment.Sentences(text))
        {
            var score = Sentiment.Score(sentence);
            if (score == 0) continue;

            var words = Sentiment.Words(sentence).ToHashSet();
            foreach (var (aspect, keys) in Keywords)
            {
                var hit = keys.Any(words.Contains)
                          || (aspect == "value" && Regex.IsMatch(sentence, @"\$\d"))
                          || (aspect == "food" && dishes.Any(d => sentence.Contains(d, StringComparison.OrdinalIgnoreCase)));
                if (hit) sums[aspect] = sums.GetValueOrDefault(aspect) + score;
            }
        }

        return sums.ToDictionary(kv => kv.Key, kv => Sentiment.ToRating(kv.Value));
    }
}

public record DishScore(string Name, int Positive, int Negative, int Mentions)
{
    public int Score => Positive - Negative;
}

/// <summary>
/// Ranks a restaurant's dishes. Each review votes once per dish: explicit "order"/"skip" picks first,
/// otherwise the sentiment of the sentence that mentions the dish. Hand-curated must-order / avoid
/// lists count as one vote each.
/// </summary>
public static class DishRanker
{
    public static List<DishScore> Rank(Restaurant r)
    {
        var names = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        void Known(string raw)
        {
            var d = raw.Trim();
            if (d.Length > 0 && !names.ContainsKey(d)) names[d] = d;
        }

        foreach (var d in r.MustOrder.Concat(r.Avoid)) Known(d);
        foreach (var v in r.Reviews)
            foreach (var d in v.RecommendedDishes.Concat(v.AvoidDishes)) Known(d);

        var pos = new Dictionary<string, int>();
        var neg = new Dictionary<string, int>();
        var mentions = new Dictionary<string, int>();
        void Vote(string raw, int sign)
        {
            var name = names[raw.Trim()];
            mentions[name] = mentions.GetValueOrDefault(name) + 1;
            if (sign > 0) pos[name] = pos.GetValueOrDefault(name) + 1;
            if (sign < 0) neg[name] = neg.GetValueOrDefault(name) + 1;
        }

        if (r.IsCurated)
        {
            foreach (var d in r.MustOrder.Where(d => d.Trim().Length > 0)) Vote(d, +1);
            foreach (var d in r.Avoid.Where(d => d.Trim().Length > 0)) Vote(d, -1);
        }

        foreach (var v in r.Reviews)
        {
            var voted = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var d in v.RecommendedDishes.Where(d => d.Trim().Length > 0))
                if (voted.Add(d.Trim())) Vote(d, +1);
            foreach (var d in v.AvoidDishes.Where(d => d.Trim().Length > 0))
                if (voted.Add(d.Trim())) Vote(d, -1);

            foreach (var sentence in Sentiment.Sentences(v.Text))
                foreach (var name in names.Keys)
                    if (!voted.Contains(name) && sentence.Contains(name, StringComparison.OrdinalIgnoreCase))
                    {
                        voted.Add(name);
                        Vote(name, Math.Sign(Sentiment.Score(sentence)));
                    }
        }

        return mentions.Keys
            .Select(n => new DishScore(n, pos.GetValueOrDefault(n), neg.GetValueOrDefault(n), mentions[n]))
            .OrderByDescending(d => d.Score)
            .ThenByDescending(d => d.Mentions)
            .ThenBy(d => d.Name)
            .ToList();
    }
}
