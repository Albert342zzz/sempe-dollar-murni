// One file, so the order is fixed: read the made-up year first, then change it.
import { afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import "./reading";
import "./saving";

afterAll(() => prisma.$disconnect());
