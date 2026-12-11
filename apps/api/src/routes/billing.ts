import { FastifyPluginAsync } from "fastify";
import { createHmac } from "crypto";

export const billingRoutes: FastifyPluginAsync = async (fastify) => {

  // GET /billing/invoices — paginated ad spend invoices for the authenticated seller
  fastify.get("/invoices", { preHandler: [fastify.authenticate] }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };
    const { page = 1, limit = 20 } = request.query as { page?: number; limit?: number };

    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const [invoices, total] = await Promise.all([
      fastify.db.adSpendInvoice.findMany({
        where: { storeId: store.id },
        skip: (Number(page) - 1) * Number(limit),
        take: Number(limit),
        orderBy: { createdAt: "desc" },
        include: {
          campaign: { select: { id: true, name: true, platform: true, status: true, dailyBudget: true } },
        },
      }),
      fastify.db.adSpendInvoice.count({ where: { storeId: store.id } }),
    ]);

    return { ok: true, data: { invoices, total, page: Number(page), limit: Number(limit) } };
  });

  // GET /billing/summary — totals by status for the seller's dashboard widget
  fastify.get("/summary", { preHandler: [fastify.authenticate] }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };
    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const [all, pending, paid] = await Promise.all([
      fastify.db.adSpendInvoice.aggregate({
        where: { storeId: store.id },
        _sum: { totalCharged: true },
        _count: true,
      }),
      fastify.db.adSpendInvoice.aggregate({
        where: { storeId: store.id, status: "PENDING" },
        _sum: { totalCharged: true },
        _count: true,
      }),
      fastify.db.adSpendInvoice.aggregate({
        where: { storeId: store.id, status: "PAID" },
        _sum: { totalCharged: true },
        _count: true,
      }),
    ]);

    return {
      ok: true,
      data: {
        totalSpend:    all._sum.totalCharged  ?? 0,
        totalCount:    all._count,
        pendingAmount: pending._sum.totalCharged ?? 0,
        pendingCount:  pending._count,
        paidAmount:    paid._sum.totalCharged    ?? 0,
        paidCount:     paid._count,
      },
    };
  });

  // POST /billing/invoices/:id/pay — create (or reuse) a Razorpay order for a pending invoice
  fastify.post("/invoices/:id/pay", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const { id } = request.params as { id: string };

    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const invoice = await fastify.db.adSpendInvoice.findFirst({
      where: { id, storeId: store.id },
      include: { campaign: { select: { name: true } } },
    });
    if (!invoice) throw fastify.httpErrors.notFound("Invoice not found");
    if (invoice.status === "PAID") return reply.code(400).send({ ok: false, error: "Invoice already paid" });
    if (invoice.status === "WAIVED") return reply.code(400).send({ ok: false, error: "Invoice has been waived" });

    const KEY_ID     = process.env.RAZORPAY_KEY_ID ?? "";
    const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET ?? "";
    const amount     = Math.round(Number(invoice.totalCharged) * 100); // paise

    // Reuse existing Razorpay order if present, else create a fresh one
    let razorpayOrderId = invoice.razorpayOrderId;
    if (!razorpayOrderId) {
      const rzRes = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Basic " + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString("base64"),
        },
        body: JSON.stringify({
          amount,
          currency: "INR",
          receipt:  `inv_${id.slice(0, 12)}`,
          notes:    { invoiceId: id, storeId: store.id, type: "ad_spend_fee" },
        }),
      });
      const rzData = await rzRes.json() as { id?: string; error?: { description: string } };
      if (!rzRes.ok || !rzData.id) {
        fastify.log.error({ rzData }, "Razorpay order creation failed");
        throw fastify.httpErrors.badGateway("Payment gateway error. Please try again.");
      }
      razorpayOrderId = rzData.id;
      await fastify.db.adSpendInvoice.update({ where: { id }, data: { razorpayOrderId } });
    }

    return reply.send({
      ok: true,
      data: {
        razorpayOrderId,
        razorpayKeyId: KEY_ID,
        amount,
        invoiceId: id,
        description: `Ad Spend Fee — ${invoice.campaign.name}`,
      },
    });
  });

  // GET /billing/wallet — wallet balance + recent transactions
  fastify.get("/wallet", { preHandler: [fastify.authenticate] }, async (request) => {
    const { sellerId } = request.user as { sellerId: string };

    const wallet = await fastify.db.sellerWallet.findUnique({
      where: { sellerId },
      include: {
        transactions: {
          orderBy: { createdAt: "desc" },
          take: 20,
        },
      },
    });

    return {
      ok: true,
      data: {
        balance:               wallet ? Number(wallet.balance) : 0,
        graceUntil:            wallet?.graceUntil ?? null,
        transactions:          wallet?.transactions ?? [],
      },
    };
  });

  // POST /billing/wallet/topup — initiate a Razorpay top-up order
  fastify.post("/wallet/topup", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const { amount: rawAmount } = request.body as { amount?: number };
    const amount = Number(rawAmount);
    if (!amount || amount < 100) {
      return reply.code(400).send({ ok: false, error: "Minimum top-up is ₹100" });
    }

    const KEY_ID     = process.env.RAZORPAY_KEY_ID ?? "";
    const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET ?? "";
    const paise      = Math.round(amount * 100);

    const rzRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Basic " + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString("base64"),
      },
      body: JSON.stringify({
        amount: paise,
        currency: "INR",
        receipt: `wallet_${sellerId.slice(0, 8)}_${Date.now()}`,
        notes: { type: "wallet_topup", sellerId },
      }),
    });
    const rzData = await rzRes.json() as { id?: string; error?: { description: string } };
    if (!rzRes.ok || !rzData.id) {
      fastify.log.error({ rzData }, "Razorpay wallet order creation failed");
      throw fastify.httpErrors.badGateway("Payment gateway error. Please try again.");
    }

    // Get or create wallet, then create a pending WalletTransaction
    const wallet = await fastify.db.sellerWallet.upsert({
      where: { sellerId },
      create: { sellerId, balance: "0.00" },
      update: {},
    });

    const tx = await fastify.db.walletTransaction.create({
      data: {
        walletId:        wallet.id,
        type:            "TOPUP",
        amount:          amount.toFixed(2),
        balanceAfter:    "0.00", // set after payment confirmed
        description:     `Wallet top-up ₹${amount}`,
        refType:         "topup",
        razorpayOrderId: rzData.id,
      },
    });

    return reply.send({
      ok: true,
      data: {
        razorpayOrderId: rzData.id,
        razorpayKeyId:   KEY_ID,
        amount:          paise,
        txId:            tx.id,
      },
    });
  });

  // POST /billing/wallet/topup/verify — HMAC verify + credit wallet
  fastify.post("/wallet/topup/verify", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      txId,
    } = request.body as {
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
      txId: string;
    };

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !txId) {
      return reply.code(400).send({ ok: false, error: "Missing payment fields" });
    }

    const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET ?? "";
    const expectedSig = createHmac("sha256", KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");
    if (expectedSig !== razorpay_signature) {
      return reply.code(400).send({ ok: false, error: "Payment verification failed" });
    }

    const tx = await fastify.db.walletTransaction.findFirst({
      where: { id: txId, wallet: { sellerId }, razorpayOrderId: razorpay_order_id, razorpayPaymentId: null },
      include: { wallet: true },
    });
    if (!tx) return reply.send({ ok: true, data: { alreadyCredited: true } });

    const newBalance = (Number(tx.wallet.balance) + Number(tx.amount)).toFixed(2);
    await fastify.db.$transaction([
      fastify.db.walletTransaction.update({
        where: { id: tx.id },
        data: { razorpayPaymentId: razorpay_payment_id, balanceAfter: newBalance },
      }),
      fastify.db.sellerWallet.update({
        where: { id: tx.walletId },
        data: {
          balance: newBalance,
          graceUntil: Number(newBalance) > 0 ? null : undefined,
        },
      }),
    ]);

    return reply.send({ ok: true, data: { balance: Number(newBalance) } });
  });

  // POST /billing/invoices/:id/verify — verify Razorpay signature, mark PAID, activate campaign
  fastify.post("/invoices/:id/verify", { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const { sellerId } = request.user as { sellerId: string };
    const { id } = request.params as { id: string };
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = request.body as {
      razorpay_order_id: string;
      razorpay_payment_id: string;
      razorpay_signature: string;
    };

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return reply.code(400).send({ ok: false, error: "Missing payment fields" });
    }

    const store = await fastify.db.store.findUnique({ where: { sellerId }, select: { id: true } });
    if (!store) throw fastify.httpErrors.notFound("Store not found");

    const invoice = await fastify.db.adSpendInvoice.findFirst({
      where: { id, storeId: store.id },
    });
    if (!invoice) throw fastify.httpErrors.notFound("Invoice not found");
    if (invoice.status === "PAID") return reply.send({ ok: true, data: { alreadyPaid: true } });

    // Verify HMAC-SHA256 signature
    const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET ?? "";
    const expectedSig = createHmac("sha256", KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    if (expectedSig !== razorpay_signature) {
      fastify.log.warn({ id, razorpay_order_id }, "Razorpay signature mismatch");
      return reply.code(400).send({ ok: false, error: "Payment verification failed" });
    }

    // Mark invoice PAID and activate the campaign
    await fastify.db.$transaction([
      fastify.db.adSpendInvoice.update({
        where: { id },
        data: {
          status:             "PAID",
          razorpayPaymentId:  razorpay_payment_id,
          paidAt:             new Date(),
        },
      }),
      fastify.db.adCampaign.update({
        where: { id: invoice.campaignId },
        data:  { status: "ACTIVE" },
      }),
    ]);

    return reply.send({ ok: true, data: { paid: true } });
  });
};
