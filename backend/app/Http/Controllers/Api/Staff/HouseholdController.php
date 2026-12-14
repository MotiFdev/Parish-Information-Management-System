<?php

namespace App\Http\Controllers\Api\Staff;

use App\Enums\ApprovalStatus;
use App\Http\Controllers\Controller;
use App\Models\Household;
use App\Models\Parishioner;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\Households;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use OpenApi\Attributes as OA;

/**
 * Households for staff: the household number, its head, address, and chapel.
 * The list comes with the parishioner directory (ParishionerController::index);
 * members join from their own parishioner record. Households are never deleted,
 * so a family's history stays in one place.
 */
class HouseholdController extends Controller
{
    /** Form field => column. */
    private const COLUMNS = [
        'address_street' => 'address_street', 'address_barangay' => 'address_barangay',
        'address_city' => 'address_city', 'chapel_id' => 'chapel_id',
    ];

    public function __construct(private AuditLogger $audit, private Households $households) {}

    #[OA\Post(path: '/api/secretary/households', summary: 'Register a household; the number is given by the system', tags: ['Staff'], responses: [new OA\Response(response: 201, description: 'The new household'), new OA\Response(response: 422, description: 'Invalid')])]
    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $household = DB::transaction(function () use ($data) {
            $household = Household::query()->create($this->columns($data));
            $this->households->setHead($household, $this->headFrom($data));

            return $household;
        });
        $household = $this->fresh($household);

        $this->audit->log('HOUSEHOLD_ADDED', 'households', (string) $household->household_id, $this->me($request), ['household_no' => $household->household_no]);

        return response()->json(['data' => self::present($household)], 201);
    }

    #[OA\Patch(path: '/api/secretary/households/{household}', summary: 'Edit a household’s head, address, or chapel', tags: ['Staff'], responses: [new OA\Response(response: 200, description: 'Saved'), new OA\Response(response: 422, description: 'Invalid')])]
    public function update(Request $request, Household $household): JsonResponse
    {
        $data = $this->validated($request);
        $before = $household->only([...array_values(self::COLUMNS), 'head_parishioner_id']);

        DB::transaction(function () use ($household, $data) {
            $household->fill($this->columns($data))->save();
            $this->households->setHead($household, $this->headFrom($data));
        });
        $household = $this->fresh($household);

        $changed = collect($before)
            ->filter(fn ($value, string $column) => $value != $household->getAttribute($column))
            ->map(fn ($value, string $column) => ['from' => $value, 'to' => $household->getAttribute($column)])
            ->all();
        if ($changed) {
            $this->audit->log('HOUSEHOLD_UPDATED', 'households', (string) $household->household_id, $this->me($request), [
                'household_no' => $household->household_no, 'changes' => $changed,
            ]);
        }

        return response()->json(['data' => self::present($household)]);
    }

    /**
     * @return array{
     *     id: string, household_no: string, head_id: ?string, address_street: string, address_barangay: string,
     *     address_city: string, chapel_id: ?string, sona_id: ?string
     * }
     */
    public static function present(Household $household): array
    {
        return [
            'id' => (string) $household->household_id,
            'household_no' => $household->household_no,
            'head_id' => $household->head_parishioner_id,
            'address_street' => $household->address_street,
            'address_barangay' => $household->address_barangay,
            'address_city' => $household->address_city,
            'chapel_id' => $household->chapel_id ? (string) $household->chapel_id : null,
            'sona_id' => $household->chapel ? (string) $household->chapel->sona_id : null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function validated(Request $request): array
    {
        return $request->validate([
            'head_id' => ['nullable', 'uuid', Rule::exists('parishioners', 'parishioner_id')->where('is_archived', false)],
            'address_street' => ['required', 'string', 'max:150'],
            'address_barangay' => ['required', 'string', 'max:100'],
            'address_city' => ['required', 'string', 'max:100'],
            'chapel_id' => ['required', 'integer', Rule::exists('chapels', 'chapel_id')->where('approval_status', ApprovalStatus::Approved->value)],
        ], [
            'head_id.exists' => 'Choose a head from the directory.',
            'address_street.required' => 'Enter the street or purok.',
            'address_barangay.required' => 'Enter the barangay.',
            'address_city.required' => 'Enter the city or municipality.',
            'chapel_id.required' => 'Choose the chapel.',
            'chapel_id.exists' => 'Choose a chapel from the list.',
        ]);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function columns(array $data): array
    {
        $out = [];
        foreach (self::COLUMNS as $field => $column) {
            $value = $data[$field] ?? null;
            $out[$column] = is_string($value) ? trim($value) : $value;
        }

        return $out;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function headFrom(array $data): ?Parishioner
    {
        return filled($data['head_id'] ?? null) ? Parishioner::query()->findOrFail($data['head_id']) : null;
    }

    private function fresh(Household $household): Household
    {
        return $household->fresh(['chapel']);
    }

    private function me(Request $request): User
    {
        /** @var User */
        return $request->user();
    }
}
