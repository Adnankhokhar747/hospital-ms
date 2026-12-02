<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Phase 9: prescriptions, IPD (wards / beds / admissions), panel (company / insurance) billing,
 * public lab report links, hospital settings (slip language, idle logout).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('hospitals', function (Blueprint $table) {
            $table->json('settings')->nullable();
        });

        // ---------------------------------------------------------------- panels
        Schema::create('panels', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('type')->default('company'); // company | insurance | government | other
            $table->string('contact_person')->nullable();
            $table->string('phone')->nullable();
            $table->string('email')->nullable();
            $table->text('address')->nullable();
            $table->decimal('discount_percent', 5, 2)->default(0);
            $table->decimal('credit_limit', 12, 2)->nullable();
            $table->boolean('is_active')->default(true);
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->unique(['hospital_id', 'name']);
        });

        Schema::table('patients', function (Blueprint $table) {
            $table->foreignId('panel_id')->nullable()->constrained()->nullOnDelete();
            $table->string('panel_member_no')->nullable();
        });
        foreach (['visits', 'lab_orders', 'pharmacy_sales'] as $t) {
            Schema::table($t, function (Blueprint $table) {
                $table->foreignId('panel_id')->nullable()->constrained()->nullOnDelete();
            });
        }

        // Panel account: debit = billed to the company, credit = received / deducted / reversed
        Schema::create('panel_ledger', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->foreignId('panel_id')->constrained()->cascadeOnDelete();
            $table->foreignId('patient_id')->nullable()->constrained()->nullOnDelete();
            $table->date('entry_date');
            $table->string('entry_type'); // charge | reversal | payment | writeoff
            $table->string('module')->nullable(); // opd | laboratory | pharmacy | ipd
            $table->nullableMorphs('source');
            $table->string('description');
            $table->decimal('debit', 12, 2)->default(0);
            $table->decimal('credit', 12, 2)->default(0);
            $table->string('payment_method')->nullable();
            $table->string('reference_no')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['hospital_id', 'panel_id', 'entry_date']);
        });

        // ---------------------------------------------------------------- prescriptions
        Schema::create('prescriptions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('rx_no');
            $table->foreignId('visit_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $table->foreignId('doctor_id')->nullable()->constrained()->nullOnDelete();
            $table->json('vitals')->nullable(); // bp, pulse, temp, weight, spo2, sugar
            $table->text('complaint')->nullable();
            $table->text('history')->nullable();
            $table->text('examination')->nullable();
            $table->text('diagnosis')->nullable();
            $table->text('advice')->nullable();
            $table->json('lab_tests')->nullable(); // [{id, name}]
            $table->date('follow_up_date')->nullable();
            $table->foreignId('pharmacy_sale_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['hospital_id', 'rx_no']);
            $table->unique('visit_id');
            $table->index(['hospital_id', 'patient_id']);
        });

        Schema::create('prescription_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('prescription_id')->constrained()->cascadeOnDelete();
            $table->foreignId('medicine_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name');
            $table->string('dose')->nullable(); // 1+0+1
            $table->unsignedSmallInteger('days')->nullable();
            $table->string('instructions')->nullable(); // after meal
            $table->unsignedInteger('qty')->nullable();
            $table->unsignedSmallInteger('sort')->default(0);
        });

        // ---------------------------------------------------------------- IPD
        Schema::create('wards', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('type')->default('general'); // general | private | semi_private | icu | ccu | nursery | emergency
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->unique(['hospital_id', 'name']);
        });

        Schema::create('beds', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->foreignId('ward_id')->constrained()->cascadeOnDelete();
            $table->string('bed_no');
            $table->decimal('daily_rate', 12, 2)->default(0);
            $table->string('status')->default('available'); // available | occupied | maintenance
            $table->timestamps();
            $table->unique(['ward_id', 'bed_no']);
        });

        Schema::create('admissions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('admission_no');
            $table->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $table->foreignId('doctor_id')->nullable()->constrained()->nullOnDelete(); // consultant in charge
            $table->foreignId('referred_by_id')->nullable()->constrained('doctors')->nullOnDelete();
            $table->foreignId('bed_id')->nullable()->constrained()->nullOnDelete(); // current bed
            $table->foreignId('panel_id')->nullable()->constrained()->nullOnDelete(); // final bill sent to
            $table->dateTime('admitted_at');
            $table->dateTime('discharged_at')->nullable();
            $table->string('status')->default('admitted'); // admitted | discharged | cancelled
            $table->text('reason')->nullable();
            $table->text('provisional_diagnosis')->nullable();
            $table->string('attendant_name')->nullable();
            $table->string('attendant_relation')->nullable();
            $table->string('attendant_phone')->nullable();
            // discharge summary
            $table->string('discharge_type')->nullable(); // normal | lama | referred | expired | dor
            $table->text('final_diagnosis')->nullable();
            $table->text('treatment')->nullable();
            $table->text('investigations')->nullable();
            $table->text('condition')->nullable();
            $table->text('discharge_medicines')->nullable();
            $table->text('discharge_advice')->nullable();
            $table->date('follow_up_date')->nullable();
            $table->decimal('discount', 12, 2)->default(0);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('discharged_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['hospital_id', 'admission_no']);
            $table->index(['hospital_id', 'status']);
        });

        // bed history (transfers); bed charges = days × rate for every stay
        Schema::create('admission_beds', function (Blueprint $table) {
            $table->id();
            $table->foreignId('admission_id')->constrained()->cascadeOnDelete();
            $table->foreignId('bed_id')->constrained();
            $table->dateTime('from_at');
            $table->dateTime('to_at')->nullable();
            $table->decimal('rate', 12, 2)->default(0);
        });

        Schema::create('admission_charges', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->foreignId('admission_id')->constrained()->cascadeOnDelete();
            $table->date('charge_date');
            $table->string('category'); // bed | doctor_visit | procedure | operation | nursing | medicine | lab | oxygen | other
            $table->string('description');
            $table->decimal('qty', 10, 2)->default(1);
            $table->decimal('rate', 12, 2)->default(0);
            $table->decimal('amount', 12, 2)->default(0);
            $table->foreignId('ledger_entry_id')->nullable()->constrained('patient_ledger')->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['hospital_id', 'charge_date']);
        });

        // ---------------------------------------------------------------- online lab report
        Schema::table('lab_orders', function (Blueprint $table) {
            $table->string('public_token', 40)->nullable()->unique();
        });
        DB::table('lab_orders')->whereNull('public_token')->orderBy('id')->each(function ($o) {
            DB::table('lab_orders')->where('id', $o->id)->update(['public_token' => Str::random(32)]);
        });
    }

    public function down(): void
    {
        Schema::table('lab_orders', fn (Blueprint $t) => $t->dropColumn('public_token'));
        Schema::dropIfExists('admission_charges');
        Schema::dropIfExists('admission_beds');
        Schema::dropIfExists('admissions');
        Schema::dropIfExists('beds');
        Schema::dropIfExists('wards');
        Schema::dropIfExists('prescription_items');
        Schema::dropIfExists('prescriptions');
        Schema::dropIfExists('panel_ledger');
        foreach (['visits', 'lab_orders', 'pharmacy_sales'] as $t) {
            Schema::table($t, fn (Blueprint $table) => $table->dropConstrainedForeignId('panel_id'));
        }
        Schema::table('patients', function (Blueprint $table) {
            $table->dropConstrainedForeignId('panel_id');
            $table->dropColumn('panel_member_no');
        });
        Schema::dropIfExists('panels');
        Schema::table('hospitals', fn (Blueprint $t) => $t->dropColumn('settings'));
    }
};
