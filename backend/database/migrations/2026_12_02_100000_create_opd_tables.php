<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('doctors', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name');
            $table->string('specialization')->nullable();
            $table->string('qualification')->nullable();
            $table->string('phone')->nullable();
            $table->string('room_no')->nullable();
            // internal = sits in this hospital and gets tokens; external = referring doctor only
            $table->string('type')->default('internal');
            $table->decimal('consultation_fee', 12, 2)->default(0);
            $table->decimal('followup_fee', 12, 2)->default(0);
            $table->unsignedSmallInteger('followup_days')->default(0);
            // Doctor's share of OPD fee
            $table->string('opd_share_type')->default('percent'); // percent | fixed
            $table->decimal('opd_share_value', 12, 2)->default(0);
            // What this doctor earns when he refers a patient
            $table->string('referral_share_type')->default('percent');
            $table->decimal('referral_share_value', 12, 2)->default(0);
            $table->unsignedSmallInteger('daily_token_limit')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('patients', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('mr_no');
            $table->string('name');
            $table->string('guardian_name')->nullable(); // father / husband
            $table->string('gender')->nullable(); // male | female | other
            $table->date('dob')->nullable();
            $table->unsignedSmallInteger('age')->nullable();
            $table->string('phone')->nullable();
            $table->string('cnic')->nullable();
            $table->string('blood_group')->nullable();
            $table->text('address')->nullable();
            $table->timestamps();
            $table->unique(['hospital_id', 'mr_no']);
            $table->index(['hospital_id', 'phone']);
            $table->index(['hospital_id', 'name']);
        });

        // OPD visit = one token for one doctor on one day
        Schema::create('visits', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $table->foreignId('doctor_id')->constrained();
            $table->foreignId('referred_by_id')->nullable()->constrained('doctors')->nullOnDelete();
            $table->date('visit_date');
            $table->unsignedInteger('token_no');
            $table->string('visit_type')->default('new'); // new | followup
            $table->decimal('fee', 12, 2)->default(0);
            $table->decimal('discount', 12, 2)->default(0);
            $table->decimal('net_amount', 12, 2)->default(0);
            $table->decimal('paid_amount', 12, 2)->default(0);
            // shares frozen at the time of booking so later rate changes don't alter history
            $table->decimal('doctor_share', 12, 2)->default(0);
            $table->decimal('referral_share', 12, 2)->default(0);
            $table->string('status')->default('waiting'); // waiting | in_progress | completed | cancelled
            $table->text('complaint')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['hospital_id', 'doctor_id', 'visit_date', 'token_no']);
            $table->index(['hospital_id', 'visit_date']);
        });

        // Patient ledger: debit = charge, credit = payment received (refund = negative credit entry as debit)
        Schema::create('patient_ledger', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->foreignId('patient_id')->constrained()->cascadeOnDelete();
            $table->date('entry_date');
            $table->string('entry_type'); // charge | payment | refund | discount
            $table->string('module')->default('opd'); // opd | laboratory | pharmacy | other
            $table->nullableMorphs('source');
            $table->string('description');
            $table->decimal('debit', 12, 2)->default(0);
            $table->decimal('credit', 12, 2)->default(0);
            $table->string('payment_method')->nullable();
            $table->string('reference_no')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['hospital_id', 'patient_id']);
            $table->index(['hospital_id', 'entry_date']);
        });

        Schema::create('audit_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->nullable()->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('action');
            $table->nullableMorphs('subject');
            $table->json('data')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('audit_logs');
        Schema::dropIfExists('patient_ledger');
        Schema::dropIfExists('visits');
        Schema::dropIfExists('patients');
        Schema::dropIfExists('doctors');
    }
};
