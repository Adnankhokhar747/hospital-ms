<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Demo / price requests sent from the public website; the platform admin follows them up. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('inquiries', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120);
            $table->string('hospital_name', 150);
            $table->string('city', 80)->nullable();
            $table->string('phone', 30);
            $table->string('email', 150)->nullable();
            $table->string('size', 20)->nullable();         // clinic / small / medium / large
            $table->string('deployment', 20)->nullable();   // cloud / offline / not_sure
            $table->json('modules')->nullable();
            $table->text('message')->nullable();
            $table->string('status', 20)->default('new');   // new / contacted / demo / converted / closed
            $table->text('notes')->nullable();
            $table->foreignId('hospital_id')->nullable()->constrained()->nullOnDelete();
            $table->string('ip', 45)->nullable();
            $table->string('user_agent', 255)->nullable();
            $table->timestamps();
            $table->index(['status', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('inquiries');
    }
};
