import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronsUpDown, GraduationCap, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { cn } from '@/lib/utils';
import {
  CourseCatalogItem,
  CourseSelectionValue,
  courseCatalogService,
} from '@/services/api/courseCatalog.service';

interface CourseCatalogueSelectProps {
  value: unknown;
  onChange: (nextVal: CourseSelectionValue | null) => void;
  courses?: CourseCatalogItem[];
  placeholder?: string;
  disabled?: boolean;
  hasError?: boolean;
}

function normalizeIncomingValue(raw: unknown): CourseSelectionValue | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    return {
      courseId: '',
      courseName: trimmed,
      category: 'Other',
      isOther: false,
      displayValue: trimmed,
    };
  }
  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const courseId = String(obj.courseId || '').trim();
    const courseName = String(obj.courseName || obj.displayValue || '').trim();
    const category = String(obj.category || 'Other').trim();
    const isOther = Boolean(obj.isOther || courseId === 'other_not_listed');
    const customCourseName = String(obj.customCourseName || '').trim();
    const displayValue = isOther
      ? customCourseName || 'Other / Not Listed'
      : String(obj.displayValue || courseName).trim();
    if (!courseId && !courseName && !customCourseName) return null;
    return {
      courseId,
      courseName,
      category,
      isOther,
      customCourseName,
      displayValue,
    };
  }
  return null;
}

export function CourseCatalogueSelect({
  value,
  onChange,
  courses: providedCourses,
  placeholder = 'Search & select course (e.g. B.Tech, BCA, MBA...)',
  disabled = false,
  hasError = false,
}: CourseCatalogueSelectProps) {
  const [open, setOpen] = useState(false);
  const [courses, setCourses] = useState<CourseCatalogItem[]>(providedCourses || []);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (providedCourses && providedCourses.length > 0) {
      setCourses(providedCourses);
      return;
    }
    let mounted = true;
    setLoading(true);
    courseCatalogService
      .listCourses({ activeOnly: true })
      .then((items) => {
        if (mounted) setCourses(items);
      })
      .catch(() => {
        // Keep empty list if offline; custom fallback still works cleanly if server responds on retry
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [providedCourses]);

  const parsedValue = useMemo(() => normalizeIncomingValue(value), [value]);

  const groupedCourses = useMemo(() => {
    const groups = new Map<string, CourseCatalogItem[]>();
    const list = courses.length > 0
      ? courses
      : [{ courseId: 'other_not_listed', courseName: 'Other / Not Listed', category: 'Other', isActive: true }];

    for (const item of list) {
      const cat = item.category || 'Other';
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat)!.push(item);
    }
    return Array.from(groups.entries());
  }, [courses]);

  const handleSelectCourse = (item: CourseCatalogItem) => {
    const isOther = item.courseId === 'other_not_listed';
    const nextCustom = isOther ? parsedValue?.customCourseName || '' : '';
    onChange({
      courseId: item.courseId,
      courseName: item.courseName,
      category: item.category || 'Other',
      isOther,
      customCourseName: nextCustom,
      displayValue: isOther ? nextCustom || item.courseName : item.courseName,
    });
    setOpen(false);
  };

  const buttonLabel = parsedValue
    ? parsedValue.isOther
      ? parsedValue.customCourseName
        ? `Other: ${parsedValue.customCourseName}`
        : 'Other / Not Listed'
      : parsedValue.courseName || parsedValue.displayValue
    : '';

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className={cn(
              'w-full justify-between h-9 sm:h-10 text-xs sm:text-sm font-normal bg-background/70 px-3',
              !buttonLabel && 'text-muted-foreground',
              hasError && 'border-destructive'
            )}
          >
            <span className="flex items-center gap-2 truncate min-w-0">
              <GraduationCap className="w-3.5 h-3.5 text-primary shrink-0" />
              <span className="truncate">{buttonLabel || placeholder}</span>
            </span>
            {loading ? (
              <Loader2 className="ml-2 h-3.5 w-3.5 animate-spin opacity-60 shrink-0" />
            ) : (
              <ChevronsUpDown className="ml-2 h-3.5 w-3.5 opacity-50 shrink-0" />
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-[var(--radix-popover-trigger-width)] min-w-[270px] p-0 bg-card border-border"
        >
          <Command>
            <CommandInput placeholder="Search B.Tech, BCA, MBBS, Commerce..." className="h-9 text-xs" />
            <CommandList className="max-h-64">
              <CommandEmpty className="py-5 text-center text-xs text-muted-foreground">
                No matching course found. Choose &ldquo;Other / Not Listed&rdquo; below.
              </CommandEmpty>
              {groupedCourses.map(([category, items]) => (
                <CommandGroup key={category} heading={category}>
                  {items.map((item) => {
                    const isSelected =
                      parsedValue?.courseId === item.courseId ||
                      (!parsedValue?.courseId && parsedValue?.courseName === item.courseName);
                    return (
                      <CommandItem
                        key={item.courseId}
                        value={`${item.courseName} ${item.abbreviation || ''} ${item.category}`}
                        onSelect={() => handleSelectCourse(item)}
                        className="text-xs flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Check
                            className={cn(
                              'h-3.5 w-3.5 text-primary shrink-0',
                              isSelected ? 'opacity-100' : 'opacity-0'
                            )}
                          />
                          <span className="truncate">{item.courseName}</span>
                        </div>
                        {item.abbreviation && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 shrink-0">
                            {item.abbreviation}
                          </Badge>
                        )}
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {parsedValue?.isOther && (
        <div className="space-y-1">
          <Input
            value={parsedValue.customCourseName || ''}
            disabled={disabled}
            placeholder="Specify your exact course / program name *"
            maxLength={120}
            onChange={(e) => {
              const txt = e.target.value;
              onChange({
                courseId: 'other_not_listed',
                courseName: 'Other / Not Listed',
                category: 'Other',
                isOther: true,
                customCourseName: txt,
                displayValue: txt.trim() || 'Other / Not Listed',
              });
            }}
            className={cn(
              'h-9 text-xs sm:text-sm bg-secondary/20',
              hasError && !parsedValue.customCourseName?.trim() && 'border-destructive'
            )}
          />
        </div>
      )}
    </div>
  );
}
