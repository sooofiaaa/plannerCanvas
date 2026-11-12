import { parseIcs, type TimetableEvent } from "../shared/timetable";
import { SyllabusError } from "./syllabus";
import { fetchPublic, readCapped } from "./webpage";

const MAX_CALENDAR_BYTES = 10 * 1024 * 1024;

export async function fetchTimetable(link: string): Promise<{ host: string; events: TimetableEvent[] }> {
  const { res, url } = await fetchPublic(link, "text/calendar,*/*;q=0.5");
  if (res.status === 401 || res.status === 403 || res.status === 404) {
    throw new SyllabusError("TimeEdit didn't accept that link. Make a new one with Subscribe in TimeEdit.", 400);
  }
  if (!res.ok) throw new SyllabusError(`TimeEdit answered with an error (${res.status}).`, 502);
  const text = new TextDecoder().decode(await readCapped(res, MAX_CALENDAR_BYTES));
  if (!/BEGIN:VCALENDAR/i.test(text)) {
    throw new SyllabusError("That link isn't a calendar. In TimeEdit, open your schedule, choose Subscribe and copy that link.", 422);
  }
  return { host: url.hostname, events: parseIcs(text) };
}
