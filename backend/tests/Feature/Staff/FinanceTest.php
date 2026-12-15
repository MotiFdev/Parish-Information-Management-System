<?php

namespace Tests\Feature\Staff;

use App\Enums\UserRole;
use App\Models\AuditLog;
use App\Models\Offering;
use App\Models\User;
use App\Support\FundAllocation;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FinanceTest extends TestCase
{
    use RefreshDatabase;

    protected bool $seed = true;

    private User $staff;

    protected function setUp(): void
    {
        parent::setUp();
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-07-20 10:00', 'Asia/Manila'));
        $this->staff = User::factory()->role(UserRole::ParishStaff)->create();
    }

    protected function tearDown(): void
    {
        CarbonImmutable::setTestNow();
        parent::tearDown();
    }

    /**
     * @return list<array{key?: string, name: string, percent: float}>
     */
    private function defaultFunds(): array
    {
        return FundAllocation::DEFAULTS;
    }

    public function test_allocation_starts_with_the_suggested_split_and_must_total_100(): void
    {
        $this->actingAs($this->staff)->getJson('/api/secretary/fund-allocation')
            ->assertOk()->assertJsonCount(8, 'funds')
            ->assertJsonPath('funds.2.name', 'Personnel Salaries and Honoraria')->assertJsonPath('funds.2.percent', 20)
            ->assertJsonPath('opening_balance', 0);

        $funds = $this->defaultFunds();
        $funds[0]['percent'] = 12.5;
        $this->putJson('/api/secretary/fund-allocation', ['opening_balance' => 0, 'funds' => $funds])
            ->assertUnprocessable()->assertJsonValidationErrors(['funds' => 'The percentages add up to 102.5%. They must total exactly 100%.']);

        $funds[7]['percent'] = 2.5;
        $funds[] = ['name' => 'Bell Tower Fund', 'percent' => 0];
        $funds[1]['name'] = 'Utilities';
        $this->putJson('/api/secretary/fund-allocation', ['opening_balance' => 150000.5, 'funds' => $funds])
            ->assertOk()->assertJsonCount(9, 'funds')
            ->assertJsonPath('funds.1.key', 'utilities')->assertJsonPath('funds.1.name', 'Utilities')
            ->assertJsonPath('opening_balance', 150000.5);

        $this->assertStringStartsWith('fund-', $this->getJson('/api/secretary/fund-allocation')->json('funds.8.key'));
        $this->assertDatabaseHas(AuditLog::class, ['action' => 'FUND_ALLOCATION_UPDATED']);
    }

    public function test_duplicate_fund_names_are_refused(): void
    {
        $funds = $this->defaultFunds();
        $funds[1]['name'] = ' church maintenance and repairs ';

        $this->actingAs($this->staff)->putJson('/api/secretary/fund-allocation', ['opening_balance' => 0, 'funds' => $funds])
            ->assertUnprocessable()->assertJsonValidationErrors(['funds.1.name']);
    }

    public function test_summary_splits_the_months_collections_and_tracks_spending_per_fund(): void
    {
        $this->actingAs($this->staff)->putJson('/api/secretary/fund-allocation', ['opening_balance' => 200000, 'funds' => $this->defaultFunds()])->assertOk();
        Offering::factory()->create(['amount' => 30000.20, 'received_on' => '2026-07-05', 'category' => 'Sunday collection']);
        Offering::factory()->create(['amount' => 2540.00, 'received_on' => '2026-07-12', 'category' => 'Donation']);
        Offering::factory()->create(['amount' => 5000.00, 'received_on' => '2026-06-28']);

        $this->postJson('/api/secretary/expenses', ['fund_key' => 'utilities', 'description' => 'Meralco bill', 'amount' => 6200.15, 'spent_on' => '2026-07-10'])
            ->assertCreated()->assertJsonPath('expense.fund_name', 'Electricity, Water and Utilities');
        $this->postJson('/api/secretary/expenses', ['fund_key' => 'personnel', 'description' => 'Sacristan honoraria', 'amount' => 18780, 'spent_on' => '2026-07-15'])->assertCreated();
        $this->postJson('/api/secretary/expenses', ['fund_key' => 'maintenance', 'description' => 'Roof repair', 'amount' => 3000, 'spent_on' => '2026-06-20'])->assertCreated();

        $response = $this->getJson('/api/secretary/finance?month=2026-07')->assertOk()
            ->assertJsonPath('currency', 'PHP')
            ->assertJsonPath('income', 32540.2)
            ->assertJsonPath('expenses', 24980.15)
            ->assertJsonPath('net', 7560.05)
            ->assertJsonPath('fund_balance', 209560.05)
            ->assertJsonPath('allocation.1.key', 'utilities')
            ->assertJsonPath('allocation.1.allocated', 4881.03)
            ->assertJsonPath('allocation.1.spent', 6200.15)
            ->assertJsonPath('allocation.1.remaining', -1319.12);

        // The shares always add back up to the month's income, to the centavo.
        $this->assertSame(3254020, (int) round(array_sum(array_column($response->json('allocation'), 'allocated')) * 100));

        // June's balance stops at the end of June.
        $this->getJson('/api/secretary/finance?month=2026-06')->assertJsonPath('fund_balance', 202000);
    }

    public function test_spending_on_a_removed_fund_still_shows_under_its_old_name(): void
    {
        $this->actingAs($this->staff)->postJson('/api/secretary/expenses', ['fund_key' => 'emergency', 'description' => 'Typhoon relief', 'amount' => 1000, 'spent_on' => '2026-07-02'])->assertCreated();
        $funds = array_values(array_filter($this->defaultFunds(), fn ($f) => $f['key'] !== 'emergency'));
        $funds[0]['percent'] += 5;
        $this->putJson('/api/secretary/fund-allocation', ['opening_balance' => 0, 'funds' => $funds])->assertOk();

        $this->getJson('/api/secretary/finance?month=2026-07')
            ->assertJsonPath('allocation.7.name', 'Emergency and Development Fund')
            ->assertJsonPath('allocation.7.percent', null)
            ->assertJsonPath('allocation.7.spent', 1000);
        $this->getJson('/api/secretary/expenses?from=2026-07&to=2026-07')->assertJsonPath('data.0.fund_current', false);
        $this->postJson('/api/secretary/expenses', ['fund_key' => 'emergency', 'description' => 'More relief', 'amount' => 50, 'spent_on' => '2026-07-03'])
            ->assertUnprocessable()->assertJsonValidationErrors(['fund_key']);
    }

    public function test_expenses_can_be_corrected_and_deleted_with_an_audit_trail(): void
    {
        $id = $this->actingAs($this->staff)->postJson('/api/secretary/expenses', ['fund_key' => 'administrative', 'description' => 'Bond paper', 'amount' => 450, 'spent_on' => '2026-07-01'])->json('expense.id');

        $this->patchJson("/api/secretary/expenses/{$id}", ['fund_key' => 'administrative', 'description' => 'Bond paper', 'amount' => 480, 'spent_on' => '2026-07-21'])
            ->assertUnprocessable()->assertJsonValidationErrors(['spent_on']);
        $this->patchJson("/api/secretary/expenses/{$id}", ['fund_key' => 'administrative', 'description' => 'Bond paper', 'payee' => 'National Book Store', 'amount' => 480, 'spent_on' => '2026-07-01'])
            ->assertOk()->assertJsonPath('expense.amount', 480)->assertJsonPath('expense.payee', 'National Book Store');
        $this->deleteJson("/api/secretary/expenses/{$id}")->assertNoContent();

        $this->assertSame(['EXPENSE_RECORDED', 'EXPENSE_UPDATED', 'EXPENSE_DELETED'], AuditLog::query()->where('record_id_affected', $id)->orderBy('timestamp')->orderBy('log_id')->pluck('action')->all());
    }

    public function test_only_the_parish_office_reaches_the_finance_pages(): void
    {
        $this->actingAs(User::factory()->role(UserRole::ParishPriest)->create());
        $this->getJson('/api/secretary/finance')->assertForbidden();
        $this->putJson('/api/secretary/fund-allocation', ['opening_balance' => 0, 'funds' => $this->defaultFunds()])->assertForbidden();
    }
}
