export const metadata = { title: "Settings — Goods Master" };

import { GoodsMasterRegistry } from "@/features/goods-master/components/goods-master-registry";

export default function GoodsMasterPage() {
  return (
    <div className="p-2 sm:p-4 lg:p-6">
      <GoodsMasterRegistry />
    </div>
  );
}
