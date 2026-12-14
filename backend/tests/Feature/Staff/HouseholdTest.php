<?php

namespace Tests\Feature\Staff;

use App\Enums\UserRole;
use App\Models\Chapel;
use App\Models\Household;
use App\Models\Parishioner;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class HouseholdTest extends TestCase
{
    use RefreshDatabase;

    protected bool $seed = true;

    private User $staff;

    protected function setUp(): void
    {
        parent::setUp();

        $this->staff = User::factory()->role(UserRole::ParishStaff)->create();
    }

    /** @return array<string, mixed> */
    private function address(array $overrides = []): array
    {
        return [
            'address_street' => 'Purok 3, Mabini St.', 'address_barangay' => 'Poblacion', 'address_city' => 'San Francisco',
            'chapel_id' => Chapel::query()->where('approval_status', 'Approved')->value('chapel_id'),
            ...$overrides,
        ];
    }

    private function person(string $first, array $overrides = []): string
    {
        return $this->actingAs($this->staff)->postJson('/api/secretary/parishioners', [
            'first_name' => $first, 'last_name' => 'Santos', 'sex' => 'Male', 'date_of_birth' => '1984-03-12',
            'place_of_birth' => 'San Francisco', ...$this->address(), ...$overrides,
        ])->assertCreated()->json('data.id');
    }

    private function register(array $overrides = []): TestResponse
    {
        return $this->actingAs($this->staff)->postJson('/api/secretary/households', $this->address($overrides));
    }

    public function test_registering_a_household_numbers_it_and_moves_the_head_in(): void
    {
        $ramon = $this->person('Ramon');

        $created = $this->register(['head_id' => $ramon])->assertCreated()->assertJsonPath('data.head_id', $ramon);
        $first = $created->json('data.id');
        $number = $created->json('data.household_no');
        $this->assertMatchesRegularExpression('/^HH-\d{4,}$/', $number);
        // Sequences don't roll back between tests, so check the next number rather than a fixed one.
        $next = 'HH-'.str_pad((string) ((int) substr($number, 3) + 1), 4, '0', STR_PAD_LEFT);
        $this->register()->assertCreated()->assertJsonPath('data.household_no', $next);

        $this->getJson('/api/secretary/parishioners')
            ->assertOk()
            ->assertJsonCount(2, 'households')
            ->assertJsonPath('data.0.household_id', $first)
            ->assertJsonPath('data.0.household_no', $number)
            ->assertJsonPath('data.0.relationship_to_head', 'Head');
        $this->assertDatabaseHas('audit_logs', ['action' => 'HOUSEHOLD_ADDED', 'record_id_affected' => $first]);
    }

    public function test_a_household_keeps_one_head_whichever_side_is_edited(): void
    {
        $ramon = $this->person('Ramon');
        $household = $this->register(['head_id' => $ramon])->json('data.id');

        // Joining as Head takes over; the old head stays a member without a relationship.
        $maria = $this->person('Maria', ['sex' => 'Female', 'household_id' => $household, 'relationship_to_head' => 'Head']);
        $this->assertSame($maria, Household::query()->find($household)->head_parishioner_id);
        $this->assertDatabaseHas('parishioners', ['parishioner_id' => $ramon, 'household_id' => $household, 'relationship_to_head' => null]);

        // A head who moves out leaves the household without one.
        $this->patchJson("/api/secretary/parishioners/{$maria}", [
            'first_name' => 'Maria', 'last_name' => 'Santos', 'sex' => 'Female', 'date_of_birth' => '1984-03-12',
            'place_of_birth' => 'San Francisco', ...$this->address(), 'household_id' => null, 'relationship_to_head' => 'Head',
        ])->assertOk()->assertJsonPath('data.household_id', null)->assertJsonPath('data.relationship_to_head', null);
        $this->assertNull(Household::query()->find($household)->head_parishioner_id);
    }

    public function test_a_member_must_say_what_they_are_to_the_head(): void
    {
        $household = $this->register()->json('data.id');

        $this->actingAs($this->staff)->postJson('/api/secretary/parishioners', [
            'first_name' => 'Juan', 'last_name' => 'Santos', 'sex' => 'Male', 'date_of_birth' => '2012-09-04',
            'place_of_birth' => 'San Francisco', ...$this->address(), 'household_id' => $household,
        ])->assertUnprocessable()->assertJsonPath('errors.relationship_to_head.0', 'Choose what this person is to the household head.');
    }

    public function test_archiving_a_member_keeps_the_household(): void
    {
        $ramon = $this->person('Ramon');
        $household = $this->register(['head_id' => $ramon])->json('data.id');

        $this->postJson("/api/secretary/parishioners/{$ramon}/archive")->assertOk();
        Parishioner::query()->whereKey($ramon)->delete();

        $this->assertDatabaseHas('households', ['household_id' => $household, 'head_parishioner_id' => null]);
    }

    public function test_only_staff_manage_households(): void
    {
        $this->actingAs(User::factory()->role(UserRole::ParishPriest)->create())
            ->postJson('/api/secretary/households', $this->address())->assertForbidden();
    }
}
