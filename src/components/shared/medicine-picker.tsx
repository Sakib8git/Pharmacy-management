"use client";

import { useEffect, useState, useTransition } from "react";
import { Check, ChevronsUpDown, Loader2, Pill } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { quickSearchMedicines, type QuickMedicineResult } from "@/features/search/actions";
import { cn } from "@/lib/utils";

export interface PickedMedicine {
  id: string;
  name: string;
}

/** Searchable medicine selector (server-side search by name, generic, brand or barcode). */
export function MedicinePicker({
  value,
  onChange,
  placeholder = "Search medicine…",
  invalid,
  className,
}: {
  value: PickedMedicine | null;
  onChange: (m: PickedMedicine) => void;
  placeholder?: string;
  invalid?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<QuickMedicineResult[]>([]);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (term.trim().length < 2) return;
    const t = setTimeout(
      () =>
        startTransition(async () => {
          try {
            setResults(await quickSearchMedicines(term));
          } catch {
            setResults([]);
          }
        }),
      200,
    );
    return () => clearTimeout(t);
  }, [term]);

  const shown = term.trim().length >= 2 ? results : [];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" aria-expanded={open} aria-invalid={invalid} className={cn("h-9 w-full justify-between font-normal", !value && "text-muted-foreground", className)}>
          <span className="truncate">{value ? value.name : placeholder}</span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-72 p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Type at least 2 letters or scan a barcode…" value={term} onValueChange={setTerm} />
          <CommandList>
            <CommandEmpty>{pending ? <Loader2 className="mx-auto size-4 animate-spin" /> : term.trim().length < 2 ? "Start typing to search." : "No medicines found."}</CommandEmpty>
            {shown.length > 0 && (
              <CommandGroup>
                {shown.map((m) => (
                  <CommandItem
                    key={m.id}
                    value={m.id}
                    onSelect={() => {
                      onChange({ id: m.id, name: m.name });
                      setOpen(false);
                    }}
                  >
                    <Pill className="text-primary" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{m.name}</div>
                      <div className="truncate text-xs text-muted-foreground">{m.detail}</div>
                    </div>
                    <span className={cn("num text-xs", m.stock === 0 ? "text-destructive" : "text-muted-foreground")}>{m.stock}</span>
                    {value?.id === m.id && <Check className="text-primary" />}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
