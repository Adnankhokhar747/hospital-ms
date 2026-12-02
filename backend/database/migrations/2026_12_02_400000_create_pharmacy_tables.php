<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Medical store. All quantities are in the smallest selling unit (tablet / bottle / vial).
 * Stock lives on batches (medicine_batches.qty); every change is also written to stock_movements
 * so a stock card can be shown for any medicine.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('medicines', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('generic_name')->nullable();
            $table->string('form')->nullable(); // Tablet, Capsule, Syrup, Injection ...
            $table->string('strength')->nullable();
            $table->string('manufacturer')->nullable();
            $table->string('barcode')->nullable();
            $table->string('rack')->nullable();
            $table->unsignedInteger('pack_size')->default(1); // units per pack (for display / purchase helper)
            $table->unsignedInteger('reorder_level')->default(0);
            $table->decimal('purchase_price', 12, 2)->default(0); // last cost per unit
            $table->decimal('sale_price', 12, 2)->default(0); // default retail per unit
            $table->boolean('is_active')->default(true);
            $table->timestamps();
            $table->index(['hospital_id', 'name']);
            $table->index(['hospital_id', 'barcode']);
        });

        Schema::create('suppliers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('contact_person')->nullable();
            $table->string('phone')->nullable();
            $table->text('address')->nullable();
            $table->decimal('opening_balance', 12, 2)->default(0); // what we owed when we started
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('medicine_batches', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->foreignId('medicine_id')->constrained()->cascadeOnDelete();
            $table->string('batch_no');
            $table->date('expiry_date')->nullable();
            $table->decimal('purchase_price', 12, 2)->default(0);
            $table->decimal('sale_price', 12, 2)->default(0);
            $table->integer('qty')->default(0);
            $table->timestamps();
            $table->index(['hospital_id', 'medicine_id', 'expiry_date']);
        });

        Schema::create('purchases', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('purchase_no');
            $table->foreignId('supplier_id')->constrained();
            $table->string('invoice_no')->nullable(); // supplier's bill #
            $table->date('purchase_date');
            $table->decimal('gross', 12, 2)->default(0);
            $table->decimal('discount', 12, 2)->default(0);
            $table->decimal('net_amount', 12, 2)->default(0);
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['hospital_id', 'purchase_no']);
        });

        Schema::create('purchase_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('purchase_id')->constrained()->cascadeOnDelete();
            $table->foreignId('medicine_id')->constrained();
            $table->foreignId('batch_id')->nullable()->constrained('medicine_batches')->nullOnDelete();
            $table->string('batch_no');
            $table->date('expiry_date')->nullable();
            $table->unsignedInteger('qty');
            $table->unsignedInteger('bonus_qty')->default(0);
            $table->decimal('purchase_price', 12, 2);
            $table->decimal('sale_price', 12, 2);
            $table->decimal('line_total', 12, 2);
            $table->timestamps();
        });

        Schema::create('supplier_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->foreignId('supplier_id')->constrained()->cascadeOnDelete();
            $table->string('voucher_no');
            $table->date('payment_date');
            $table->decimal('amount', 12, 2);
            $table->string('payment_method')->default('cash');
            $table->string('reference_no')->nullable();
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['hospital_id', 'voucher_no']);
        });

        Schema::create('purchase_returns', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('return_no');
            $table->foreignId('supplier_id')->constrained();
            $table->date('return_date');
            $table->decimal('amount', 12, 2)->default(0);
            $table->text('notes')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['hospital_id', 'return_no']);
        });

        Schema::create('purchase_return_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('purchase_return_id')->constrained()->cascadeOnDelete();
            $table->foreignId('medicine_id')->constrained();
            $table->foreignId('batch_id')->constrained('medicine_batches');
            $table->unsignedInteger('qty');
            $table->decimal('unit_price', 12, 2);
            $table->decimal('line_total', 12, 2);
            $table->timestamps();
        });

        Schema::create('pharmacy_sales', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('sale_no');
            $table->foreignId('patient_id')->nullable()->constrained()->nullOnDelete(); // null = walk-in
            $table->string('customer_name')->nullable();
            $table->string('customer_phone')->nullable();
            $table->foreignId('doctor_id')->nullable()->constrained('doctors')->nullOnDelete(); // prescribing doctor
            $table->date('sale_date');
            $table->decimal('gross', 12, 2)->default(0);
            $table->decimal('discount', 12, 2)->default(0);
            $table->decimal('net_amount', 12, 2)->default(0);
            $table->decimal('paid_amount', 12, 2)->default(0);
            $table->decimal('cost_amount', 12, 2)->default(0); // for profit
            $table->decimal('returned_amount', 12, 2)->default(0);
            $table->string('payment_method')->default('cash');
            $table->string('reference_no')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['hospital_id', 'sale_no']);
            $table->index(['hospital_id', 'sale_date']);
        });

        Schema::create('pharmacy_sale_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('pharmacy_sale_id')->constrained()->cascadeOnDelete();
            $table->foreignId('medicine_id')->constrained();
            $table->foreignId('batch_id')->constrained('medicine_batches');
            $table->string('medicine_name');
            $table->string('batch_no');
            $table->date('expiry_date')->nullable();
            $table->unsignedInteger('qty');
            $table->unsignedInteger('returned_qty')->default(0);
            $table->decimal('unit_price', 12, 2);
            $table->decimal('unit_cost', 12, 2);
            $table->decimal('line_total', 12, 2);
            $table->timestamps();
        });

        Schema::create('pharmacy_returns', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->string('return_no');
            $table->foreignId('pharmacy_sale_id')->constrained()->cascadeOnDelete();
            $table->date('return_date');
            $table->decimal('amount', 12, 2); // value of goods returned (after proportional discount)
            $table->decimal('refund_amount', 12, 2)->default(0); // cash given back
            $table->string('refund_method')->default('cash');
            $table->decimal('cost_amount', 12, 2)->default(0);
            $table->string('reason')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['hospital_id', 'return_no']);
        });

        Schema::create('pharmacy_return_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('pharmacy_return_id')->constrained()->cascadeOnDelete();
            $table->foreignId('pharmacy_sale_item_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('qty');
            $table->decimal('amount', 12, 2);
            $table->timestamps();
        });

        // Every stock change: purchase (+), sale (-), sale_return (+), purchase_return (-), adjustment (+/-)
        Schema::create('stock_movements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('hospital_id')->constrained()->cascadeOnDelete();
            $table->foreignId('medicine_id')->constrained()->cascadeOnDelete();
            $table->foreignId('batch_id')->constrained('medicine_batches')->cascadeOnDelete();
            $table->date('movement_date');
            $table->string('type');
            $table->integer('qty'); // signed
            $table->string('reference')->nullable(); // doc number
            $table->nullableMorphs('source');
            $table->string('reason')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['hospital_id', 'medicine_id', 'movement_date']);
        });
    }

    public function down(): void
    {
        foreach (['stock_movements', 'pharmacy_return_items', 'pharmacy_returns', 'pharmacy_sale_items', 'pharmacy_sales',
            'purchase_return_items', 'purchase_returns', 'supplier_payments', 'purchase_items', 'purchases',
            'medicine_batches', 'suppliers', 'medicines'] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
