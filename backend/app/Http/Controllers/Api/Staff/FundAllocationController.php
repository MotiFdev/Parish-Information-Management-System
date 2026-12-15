<?php

namespace App\Http\Controllers\Api\Staff;

use App\Http\Controllers\Controller;
use App\Models\ParishSetting;
use App\Models\User;
use App\Services\AuditLogger;
use App\Support\FundAllocation;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator as ValidatorFactory;
use Illuminate\Support\Str;
use Illuminate\Validation\Validator;
use OpenApi\Attributes as OA;

/**
 * Settings > Fund allocation: how collections are divided among the parish's
 * funds (percentages totalling 100), and the opening fund balance.
 */
class FundAllocationController extends Controller
{
    public function __construct(private AuditLogger $audit) {}

    #[OA\Get(path: '/api/secretary/fund-allocation', summary: 'The funds, their share of collections, and the opening balance', tags: ['Staff'], responses: [new OA\Response(response: 200, description: 'funds, opening_balance, defaults')])]
    public function show(): JsonResponse
    {
        return response()->json($this->present());
    }

    #[OA\Put(
        path: '/api/secretary/fund-allocation',
        summary: 'Save the fund allocation',
        description: 'funds: a list of {key (omit for a new fund), name, percent}; the percents must total 100. opening_balance: pesos on hand before the first ledger entry.',
        tags: ['Staff'],
        responses: [new OA\Response(response: 200, description: 'Saved'), new OA\Response(response: 422, description: 'Invalid')],
    )]
    public function update(Request $request): JsonResponse
    {
        $data = ValidatorFactory::make($request->all(), [
            'opening_balance' => ['required', 'numeric', 'min:0', 'max:9999999999.99', 'decimal:0,2'],
            'funds' => ['required', 'array', 'min:1', 'max:'.FundAllocation::MAX_FUNDS],
            'funds.*.key' => ['nullable', 'string', 'max:40', 'distinct'],
            'funds.*.name' => ['required', 'string', 'max:80'],
            'funds.*.percent' => ['required', 'numeric', 'min:0', 'max:100', 'decimal:0,2'],
        ], [
            'opening_balance.required' => 'Enter the opening balance in pesos, or 0.',
            'opening_balance.min' => 'The opening balance can’t be below zero.',
            'funds.min' => 'Keep at least one fund.',
            'funds.max' => 'Use at most '.FundAllocation::MAX_FUNDS.' funds.',
            'funds.*.name.required' => 'Name the fund.',
            'funds.*.percent.required' => 'Enter a percentage, or 0.',
            'funds.*.percent.decimal' => 'Use at most two decimal places.',
        ])->after(function (Validator $v) use ($request) {
            $funds = (array) $request->input('funds', []);
            $hundredths = array_sum(array_map(fn ($f) => (int) round(((float) ($f['percent'] ?? 0)) * 100), $funds));
            if ($funds && $hundredths !== 10000) {
                $v->errors()->add('funds', 'The percentages add up to '.rtrim(rtrim(number_format($hundredths / 100, 2), '0'), '.').'%. They must total exactly 100%.');
            }
            $names = array_map(fn ($f) => Str::lower(trim((string) ($f['name'] ?? ''))), $funds);
            foreach (array_diff_assoc($names, array_unique($names)) as $i => $name) {
                if ($name !== '') {
                    $v->errors()->add("funds.{$i}.name", 'Another fund already has this name.');
                }
            }
        })->validate();

        /** @var User $me */
        $me = $request->user();
        $known = array_column(FundAllocation::funds(), null, 'key');
        $funds = array_map(fn (array $f) => [
            'key' => isset($f['key']) && isset($known[$f['key']]) ? $f['key'] : 'fund-'.Str::lower(Str::random(8)),
            'name' => trim($f['name']),
            'percent' => round((float) $f['percent'], 2),
        ], $data['funds']);
        $opening = number_format((float) $data['opening_balance'], 2, '.', '');

        $before = $this->present();
        DB::transaction(function () use ($funds, $opening, $me) {
            ParishSetting::put(FundAllocation::SETTING, (string) json_encode($funds), $me);
            ParishSetting::put('opening_balance', $opening, $me);
        });
        $after = $this->present();

        if ($before['funds'] !== $after['funds'] || $before['opening_balance'] !== $after['opening_balance']) {
            $this->audit->log('FUND_ALLOCATION_UPDATED', 'parish_settings', FundAllocation::SETTING, $me, [
                'subject' => 'Fund allocation',
                'note' => collect($funds)->map(fn ($f) => "{$f['name']} {$f['percent']}%")->implode(', ').'; opening balance ₱'.number_format((float) $opening, 2),
            ]);
        }

        return response()->json($after);
    }

    /**
     * @return array{funds: list<array{key: string, name: string, percent: float}>, opening_balance: float, defaults: list<array{key: string, name: string, percent: float}>}
     */
    private function present(): array
    {
        return [
            'funds' => FundAllocation::funds(),
            'opening_balance' => FundAllocation::openingBalance(),
            'defaults' => FundAllocation::DEFAULTS,
        ];
    }
}
