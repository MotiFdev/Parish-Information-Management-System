<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** What a member is to the household head. */
    private const RELATIONSHIPS = ['Head', 'Spouse', 'Child', 'Parent', 'Relative', 'Other'];

    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // The household number comes from a sequence so two clerks saving at once never get the same one.
        DB::statement('CREATE SEQUENCE household_no_seq START 1');

        Schema::create('households', function (Blueprint $table) {
            $table->id('household_id');
            $table->string('household_no', 32)->unique()
                ->default(DB::raw("('HH-' || lpad(nextval('household_no_seq')::text, 4, '0'))"));
            $table->foreignUuid('head_parishioner_id')->nullable()->index()
                ->constrained('parishioners', 'parishioner_id')->nullOnDelete();
            $table->string('address_street', 150);
            $table->string('address_barangay', 100)->index();
            $table->string('address_city', 100);
            $table->integer('chapel_id')->nullable()->index();
            $table->timestampTz('created_at')->useCurrent();
            $table->timestampTz('updated_at')->useCurrent();

            $table->foreign('chapel_id')->references('chapel_id')->on('chapels')
                ->cascadeOnUpdate()->nullOnDelete();
        });

        DB::statement('ALTER SEQUENCE household_no_seq OWNED BY households.household_no');

        Schema::table('parishioners', function (Blueprint $table) {
            $table->foreignId('household_id')->nullable()->index()
                ->constrained('households', 'household_id')->nullOnDelete();
            $table->string('relationship_to_head', 20)->nullable();
        });

        $allowed = implode(', ', array_map(fn (string $r) => "'{$r}'", self::RELATIONSHIPS));
        DB::statement("ALTER TABLE parishioners ADD CONSTRAINT parishioners_relationship_to_head_check
            CHECK (relationship_to_head IS NULL OR relationship_to_head IN ({$allowed}))");
        // A relationship only means something inside a household.
        DB::statement('ALTER TABLE parishioners ADD CONSTRAINT parishioners_relationship_needs_household_check
            CHECK (relationship_to_head IS NULL OR household_id IS NOT NULL)');
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        DB::statement('ALTER TABLE parishioners DROP CONSTRAINT IF EXISTS parishioners_relationship_needs_household_check');
        DB::statement('ALTER TABLE parishioners DROP CONSTRAINT IF EXISTS parishioners_relationship_to_head_check');
        Schema::table('parishioners', function (Blueprint $table) {
            $table->dropForeign(['household_id']);
            $table->dropColumn(['household_id', 'relationship_to_head']);
        });
        Schema::dropIfExists('households');
        DB::statement('DROP SEQUENCE IF EXISTS household_no_seq');
    }
};
