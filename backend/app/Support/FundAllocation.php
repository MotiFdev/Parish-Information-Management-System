<?php

namespace App\Support;

use App\Models\ParishSetting;

/**
 * How the parish divides what it collects among its funds, kept by the office
 * in Settings > Fund allocation and stored as JSON in parish_settings. The
 * percentages always total exactly 100.
 */
final class FundAllocation
{
    public const SETTING = 'fund_allocation';

    public const MAX_FUNDS = 20;

    /** @var list<array{key: string, name: string, percent: float}> */
    public const DEFAULTS = [
        ['key' => 'maintenance', 'name' => 'Church Maintenance and Repairs', 'percent' => 10.0],
        ['key' => 'utilities', 'name' => 'Electricity, Water and Utilities', 'percent' => 15.0],
        ['key' => 'personnel', 'name' => 'Personnel Salaries and Honoraria', 'percent' => 20.0],
        ['key' => 'pastoral', 'name' => 'Pastoral and Liturgical Activities', 'percent' => 15.0],
        ['key' => 'outreach', 'name' => 'Community Outreach and Charitable Programs', 'percent' => 15.0],
        ['key' => 'formation', 'name' => 'Youth and Religious Formation', 'percent' => 10.0],
        ['key' => 'administrative', 'name' => 'Administrative Expenses', 'percent' => 10.0],
        ['key' => 'emergency', 'name' => 'Emergency and Development Fund', 'percent' => 5.0],
    ];

    /**
     * The saved allocation, or the suggested one when none is saved yet.
     *
     * @return list<array{key: string, name: string, percent: float}>
     */
    public static function funds(): array
    {
        $saved = json_decode(ParishSetting::value(self::SETTING), true);
        if (! is_array($saved) || $saved === []) {
            return self::DEFAULTS;
        }

        return array_values(array_map(fn (array $f) => [
            'key' => (string) $f['key'],
            'name' => (string) $f['name'],
            'percent' => (float) $f['percent'],
        ], $saved));
    }

    /**
     * Money on hand before the first entry in the ledgers.
     */
    public static function openingBalance(): float
    {
        return round((float) ParishSetting::value('opening_balance'), 2);
    }

    /**
     * Divides an amount among the funds to the centavo. Rounding leftovers go to
     * the funds with the largest remainders, so the shares add up to the amount.
     *
     * @param  list<array{key: string, name: string, percent: float}>  $funds
     * @return array<string, float> fund key => share in pesos
     */
    public static function split(float $amount, array $funds): array
    {
        $centavos = (int) round($amount * 100);
        $exact = [];
        foreach ($funds as $f) {
            $exact[$f['key']] = $centavos * $f['percent'] / 100;
        }
        $shares = array_map(fn (float $v) => (int) floor($v), $exact);
        $left = $centavos - array_sum($shares);
        $remainders = [];
        foreach ($exact as $key => $v) {
            $remainders[$key] = $v - $shares[$key];
        }
        arsort($remainders);
        foreach (array_slice(array_keys($remainders), 0, max(0, $left)) as $key) {
            $shares[$key]++;
        }

        return array_map(fn (int $c) => $c / 100, $shares);
    }
}
