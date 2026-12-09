import { PrismaClient, UserRole } from "./generated";
import { createHash } from "crypto";

const prisma = new PrismaClient();

// Simple SHA-256 hash — replace with bcrypt in production
function hashPassword(plain: string): string {
  return createHash("sha256").update(plain).digest("hex");
}

async function main() {
  console.log("Seeding BrandStack database...");

  // Admin user
  const admin = await prisma.platformUser.upsert({
    where: { email: "admin@brandstack.in" },
    update: {},
    create: {
      email: "admin@brandstack.in",
      passwordHash: hashPassword("Admin@123"),
      name: "BrandStack Admin",
      role: UserRole.ADMIN,
    },
  });
  console.log(`  ✓ Admin user: ${admin.email}`);

  // Ops user
  const ops = await prisma.platformUser.upsert({
    where: { email: "ops@brandstack.in" },
    update: {},
    create: {
      email: "ops@brandstack.in",
      passwordHash: hashPassword("Ops@123"),
      name: "BrandStack Ops",
      role: UserRole.OPS,
    },
  });
  console.log(`  ✓ Ops user: ${ops.email}`);

  // Sample pincode risk data (top 10 high-risk pincodes)
  const pincodes = [
    { pincode: "110001", rtoRate: 0.28, deliveryRate: 0.72, avgAttempts: 1.8, codAvailable: true, topCourier: "delhivery", sampleSize: 1200 },
    { pincode: "400001", rtoRate: 0.19, deliveryRate: 0.81, avgAttempts: 1.4, codAvailable: true, topCourier: "xpressbees", sampleSize: 2100 },
    { pincode: "560001", rtoRate: 0.15, deliveryRate: 0.85, avgAttempts: 1.2, codAvailable: true, topCourier: "shadowfax", sampleSize: 980 },
    { pincode: "600001", rtoRate: 0.22, deliveryRate: 0.78, avgAttempts: 1.6, codAvailable: true, topCourier: "ecom", sampleSize: 760 },
    { pincode: "700001", rtoRate: 0.31, deliveryRate: 0.69, avgAttempts: 2.1, codAvailable: true, topCourier: "delhivery", sampleSize: 1450 },
    { pincode: "500001", rtoRate: 0.17, deliveryRate: 0.83, avgAttempts: 1.3, codAvailable: true, topCourier: "shadowfax", sampleSize: 870 },
    { pincode: "380001", rtoRate: 0.21, deliveryRate: 0.79, avgAttempts: 1.5, codAvailable: true, topCourier: "xpressbees", sampleSize: 630 },
    { pincode: "302001", rtoRate: 0.35, deliveryRate: 0.65, avgAttempts: 2.3, codAvailable: false, topCourier: "delhivery", sampleSize: 420 },
    { pincode: "226001", rtoRate: 0.42, deliveryRate: 0.58, avgAttempts: 2.8, codAvailable: false, topCourier: "ecom", sampleSize: 310 },
    { pincode: "208001", rtoRate: 0.38, deliveryRate: 0.62, avgAttempts: 2.5, codAvailable: false, topCourier: "delhivery", sampleSize: 280 },
  ];

  for (const p of pincodes) {
    await prisma.pincodeRisk.upsert({
      where: { pincode: p.pincode },
      update: { ...p },
      create: { ...p },
    });
  }
  console.log(`  ✓ Pincode risk: ${pincodes.length} records`);

  console.log("\nSeed complete.");
  console.log("\nDefault credentials:");
  console.log("  Admin panel: admin@brandstack.in / Admin@123");
  console.log("  Ops panel:   ops@brandstack.in  / Ops@123");
  console.log("\n  ⚠️  Change these passwords immediately in production.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
