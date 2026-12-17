<?php

namespace Database\Seeders;

use App\Enums\ApprovalStatus;
use App\Enums\UserRole;
use App\Models\SacramentalRecord;
use App\Models\SacramentalRecordCorrection;
use App\Models\User;
use App\Services\SacramentalRegister;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;

/**
 * One correction waiting for the parish priest in each register, so
 * Sacramental Review has something to approve or reject. Files them on the
 * oldest entries SacramentalRegisterSeeder added, as the secretary would.
 * Runs when APP_ENV=local or SEED_SAMPLE_REGISTERS=true. Safe to re-run: a
 * register that already has a correction waiting is skipped.
 */
class SacramentalReviewSeeder extends Seeder
{
    private const PARISH = 'Sacred Heart of Jesus Parish';

    private const OTHER_PARISH = 'San Isidro Labrador Parish';

    private const CEMETERIES = ['Municipal Cemetery', 'Sacred Heart Memorial Park'];

    public function __construct(private SacramentalRegister $register) {}

    public function run(): void
    {
        if (! SacramentalRegisterSeeder::shouldRun()) {
            return;
        }

        $by = User::query()->whereHas('role', fn ($q) => $q->where('role_name', UserRole::ParishStaff->value))->first()
            ?? User::query()->whereHas('role', fn ($q) => $q->where('role_name', UserRole::SystemAdministrator->value))->first();
        if (! $by) {
            $this->command?->warn('No staff or admin account to file the corrections under; run PortalUserSeeder first.');

            return;
        }

        $filed = 0;
        foreach (SacramentalRegister::TYPES as $type) {
            $waiting = SacramentalRecordCorrection::query()
                ->where('status', ApprovalStatus::Pending->value)
                ->whereHas('record.sacramentType', fn ($q) => $q->where('name', $type))
                ->exists();
            if ($waiting) {
                continue;
            }

            $record = SacramentalRecord::query()
                ->with(SacramentalRegister::relations())
                ->whereHas('sacramentType', fn ($q) => $q->where('name', $type))
                ->whereDoesntHave('corrections')
                ->orderBy('event_date')
                ->first();
            if (! $record) {
                $this->command?->warn("The {$type} register has no entries; run SacramentalRegisterSeeder first.");

                continue;
            }

            $current = $this->register->valuesOf($record);
            $proposed = $this->propose($type, $current);
            $changes = $this->register->diff($type, $current, $proposed);
            if (! $changes) {
                continue;
            }

            $record->corrections()->create([
                'proposed_values' => $proposed,
                'changes' => $changes,
                'requested_by_user_id' => $by->user_id,
            ]);
            $filed++;
        }

        $this->command?->info("Filed {$filed} sample corrections for Sacramental Review.");
    }

    /**
     * The entry's values with one typical clerical error fixed.
     *
     * @param  array<string, string>  $values
     * @return array<string, string>
     */
    private function propose(string $type, array $values): array
    {
        return match ($type) {
            'Baptism' => [...$values, 'date_of_birth' => $values['date_of_birth'] === ''
                ? ''
                : CarbonImmutable::parse($values['date_of_birth'])->subDay()->toDateString()],
            'Confirmation' => [...$values, 'baptismal_parish' => $values['baptismal_parish'] === self::PARISH ? self::OTHER_PARISH : self::PARISH],
            'Marriage' => [...$values, 'marriage_license_no' => (string) preg_replace_callback('/\d+$/', fn (array $m) => (string) ((int) $m[0] + 1), $values['marriage_license_no'])],
            default => [...$values, 'place_of_burial' => $values['place_of_burial'] === self::CEMETERIES[0] ? self::CEMETERIES[1] : self::CEMETERIES[0]],
        };
    }
}
