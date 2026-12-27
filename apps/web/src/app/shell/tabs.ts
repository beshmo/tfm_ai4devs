import { DiaryPage } from "../../features/diary/DiaryPage";
import { ObjectivesPage } from "../../features/objectives/ObjectivesPage";
import { ReportPage } from "../../features/report/ReportPage";
import { TasksPage } from "../../features/tasks/TasksPage";

/** The tabs of the application, in the order they are shown. */
export const tabs = [
  { path: "/diary", label: "Diario", Page: DiaryPage },
  { path: "/tasks", label: "Tareas", Page: TasksPage },
  { path: "/objectives", label: "Objetivos", Page: ObjectivesPage },
  { path: "/report", label: "Informe", Page: ReportPage },
] as const;

export const HOME_PATH = tabs[0].path;
