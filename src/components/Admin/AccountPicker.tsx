"use client";

import { createContext, useContext } from "react";
import Select from "@/components/Select";

export type AccountOption = { id: number; name: string; isDefault: boolean };

const AccountsContext = createContext<AccountOption[]>([]);

// Pages with money forms wrap them in this so the forms can offer the
// cash/bank accounts without passing them through every component.
export function AccountsProvider({ accounts, children }: { accounts: AccountOption[]; children: React.ReactNode }) {
  return <AccountsContext.Provider value={accounts}>{children}</AccountsContext.Provider>;
}

export const useAccounts = () => useContext(AccountsContext);

// "Dari/ke akun" picker. Hidden while there is only one account; null means
// the default account.
export function AccountSelect({
  label,
  value,
  onChange,
  className = "",
}: {
  label: string;
  value: number | null;
  onChange: (id: number | null) => void;
  className?: string;
}) {
  const accounts = useAccounts();
  if (accounts.length < 2) return null;
  const fallback = accounts.find((a) => a.isDefault) ?? accounts[0];
  return (
    <div className={`min-w-0 ${className}`}>
      <span className="mb-1 block text-xs font-medium text-ink/60">{label}</span>
      <Select
        label={label}
        value={String(value ?? fallback.id)}
        onChange={(v) => onChange(Number(v) === fallback.id && fallback.isDefault ? null : Number(v))}
        options={accounts.map((a) => ({ value: String(a.id), label: a.name }))}
      />
    </div>
  );
}
