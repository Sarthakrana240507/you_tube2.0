import { useEffect } from "react";
import { useTheme } from "next-themes";
import { Check, Clock, Monitor, Moon, Sun } from "lucide-react";
import { useStorage, writeStorage } from "@/lib/storage";
import { getUserLocation } from "@/utils/getLocation";
import { getTheme } from "@/utils/themeUtils";
import { getCurrentHour } from "@/utils/timeUtils";
import { Button } from "./ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./ui/dropdown-menu";

// "Auto" is the original region and time rule, kept as an extra choice.
const AUTO = "theme-auto";
const options = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
  { value: "auto", label: "Auto (region & time)", icon: Clock },
];

export default function ThemeMenu() {
  const { theme, setTheme } = useTheme();
  const auto = useStorage(AUTO) === "1";

  useEffect(() => {
    if (!auto) return;
    let active = true;
    getUserLocation().then((state) => active && setTheme(getTheme(state, getCurrentHour())));
    return () => {
      active = false;
    };
  }, [auto, setTheme]);

  const choose = (value: string) => {
    writeStorage(AUTO, value === "auto" ? "1" : null);
    if (value !== "auto") setTheme(value);
  };
  const selected = auto ? "auto" : theme;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Change theme">
          <Sun className="h-5 w-5 dark:hidden" />
          <Moon className="hidden h-5 w-5 dark:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {options.map(({ value, label, icon: Icon }) => (
          <DropdownMenuItem key={value} onClick={() => choose(value)}>
            <Icon className="mr-2 h-4 w-4" />
            <span className="flex-1">{label}</span>
            {selected === value && <Check className="ml-3 h-4 w-4" aria-label="selected" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
