<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Commission a doctor earns on lab tests he prescribes / refers
        Schema::table('doctors', function (Blueprint $table) {
            $table->string('lab_share_type')->default('percent')->after('referral_share_value');
            $table->decimal('lab_share_value', 12, 2)->default(0)->after('lab_share_type');
        });

        // A "test" is what is billed (e.g. CBC). It has 1+ parameters that get results (Hb, TLC, ...)
        Schema::create('lab_tests', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('code')->nullable();
            $table->string('name');
            $table->string('category')->default('General'); // Hematology, Biochemistry, ...
            $table->string('sample_type')->nullable(); // Blood, Urine, Serum ...
            $table->decimal('price', 12, 2)->default(0);
            $table->unsignedSmallInteger('turnaround_hours')->nullable();
            $table->text('notes')->nullable(); // printed under the result (method / interpretation)
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->index(['hospital_id', 'name']);
        });

        Schema::create('lab_test_parameters', function (Blueprint $table) {
            $table->id();
            $table->foreignId('lab_test_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('unit')->nullable();
            $table->string('result_type')->default('numeric'); // numeric | text
            $table->decimal('min_value', 12, 3)->nullable();
            $table->decimal('max_value', 12, 3)->nullable();
            $table->decimal('female_min', 12, 3)->nullable(); // if set, used for female patients
            $table->decimal('female_max', 12, 3)->nullable();
            $table->string('normal_text')->nullable(); // e.g. "Negative", or a custom range text
            $table->string('options')->nullable(); // comma list for text results e.g. "Negative,Positive"
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->timestamps();
        });

        Schema::create('lab_orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('order_no');
            $table->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $table->foreignId('referred_by_id')->nullable()->constrained('doctors')->nullOnDelete();
            $table->foreignId('visit_id')->nullable()->constrained()->nullOnDelete();
            $table->date('order_date');
            $table->decimal('gross', 12, 2)->default(0);
            $table->decimal('discount', 12, 2)->default(0);
            $table->decimal('net_amount', 12, 2)->default(0);
            $table->decimal('paid_amount', 12, 2)->default(0);
            $table->decimal('referral_share', 12, 2)->default(0); // frozen doctor commission
            // pending | collected | in_progress | completed | cancelled
            $table->string('status')->default('pending');
            $table->text('remarks')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['hospital_id', 'order_no']);
            $table->index(['hospital_id', 'order_date']);
        });

        Schema::create('lab_order_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('lab_order_id')->constrained()->cascadeOnDelete();
            $table->foreignId('lab_test_id')->nullable()->constrained()->nullOnDelete();
            $table->string('test_name');
            $table->string('category')->nullable();
            $table->string('sample_type')->nullable();
            $table->decimal('price', 12, 2)->default(0);
            // pending | collected | resulted | verified
            $table->string('status')->default('pending');
            $table->timestamp('collected_at')->nullable();
            $table->foreignId('collected_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('resulted_at')->nullable();
            $table->foreignId('resulted_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('verified_at')->nullable();
            $table->foreignId('verified_by')->nullable()->constrained('users')->nullOnDelete();
            $table->text('remarks')->nullable();
            $table->timestamps();
        });

        Schema::create('lab_results', function (Blueprint $table) {
            $table->id();
            $table->foreignId('lab_order_item_id')->constrained()->cascadeOnDelete();
            $table->foreignId('lab_test_parameter_id')->nullable()->constrained()->nullOnDelete();
            // snapshot so later catalog edits don't change old reports
            $table->string('parameter_name');
            $table->string('unit')->nullable();
            $table->string('normal_range')->nullable();
            $table->string('value')->nullable();
            $table->string('flag')->nullable(); // L | H | null
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('lab_results');
        Schema::dropIfExists('lab_order_items');
        Schema::dropIfExists('lab_orders');
        Schema::dropIfExists('lab_test_parameters');
        Schema::dropIfExists('lab_tests');
        Schema::table('doctors', function (Blueprint $table) {
            $table->dropColumn(['lab_share_type', 'lab_share_value']);
        });
    }
};
