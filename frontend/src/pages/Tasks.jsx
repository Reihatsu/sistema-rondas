import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ListChecks,
  Pencil,
  Plus,
  PowerOff,
  RefreshCw,
  Search,
  ShieldAlert,
} from "lucide-react";

import { useAuth } from "../auth/AuthContext";
import {
  Badge,
  ConfirmDialog,
  ErrorAlert,
  Modal,
  Notice,
  PageHeader,
  Pagination,
  cn,
} from "../components/ui";
import {
  companiesApi,
  getErrorMessage,
  tasksApi,
  usersApi,
} from "../services/api";
import {
  TASK_EXECUTION_STATUS_LABELS,
  TASK_EXECUTION_STATUS_TONES,
  TASK_TYPE_LABELS,
  TASK_TYPE_TONES,
  WEEKDAY_FULL_LABELS,
  WEEKDAY_LABELS,
  formatDateTime,
  formatLocalTime,
  formatPlainDate,
  formatSchedule,
  todayIsoDate,
} from "../utils/format";

const PAGE_SIZE = 10;
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];
const DEFAULT_WEEKDAYS = [1, 2, 3, 4, 5];
const STATUS_OPTIONS = ["PENDING", "COMPLETED", "NOT_COMPLETED"];

const EMPTY_FORM = {
  company_id: "",
  guard_id: "",
  title: "",
  description: "",
  task_type: "MANUAL",
  is_recurring: true,
  days_of_week: DEFAULT_WEEKDAYS,
  specific_date: "",
  due_time: "",
  is_active: true,
};

/** Valor `HH:MM` para <input type="time"> desde un `time` del backend. */
function toTimeInput(value) {
  const text = String(value || "");
  return text.length >= 5 ? text.slice(0, 5) : "";
}

/** Estado de una ejecución con un punto de color. */
function ExecutionStatusBadge({ status }) {
  return (
    <Badge tone={TASK_EXECUTION_STATUS_TONES[status] || "neutral"}>
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          status === "COMPLETED" && "bg-emerald-500",
          status === "NOT_COMPLETED" && "bg-red-500",
          status === "PENDING" && "bg-slate-400",
        )}
        aria-hidden="true"
      />
      {TASK_EXECUTION_STATUS_LABELS[status] || status}
    </Badge>
  );
}

/** Fila de la tabla de programación de tareas. */
function TaskRow({ task, canManage, onEdit, onDeactivate }) {
  return (
    <tr>
      <td>
        <div className="min-w-[220px]">
          <p className="font-semibold text-slate-800">{task.title}</p>
          <p className="mt-0.5 max-w-[340px] truncate text-xs text-slate-500">
            {task.description || "Sin descripción"}
          </p>
        </div>
      </td>
      <td>
        <Badge tone="purple">
          {task.company?.name || `Empresa #${task.company_id}`}
        </Badge>
      </td>
      <td className="whitespace-nowrap text-xs text-slate-600">
        {task.guard?.name || "Sin asignar"}
      </td>
      <td className="whitespace-nowrap text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          {formatSchedule(task)}
        </span>
      </td>
      <td>
        <Badge tone={TASK_TYPE_TONES[task.task_type] || "neutral"}>
          {TASK_TYPE_LABELS[task.task_type] || task.task_type}
        </Badge>
      </td>
      <td>
        <Badge tone={task.is_active ? "success" : "neutral"}>
          {task.is_active ? "Activa" : "Inactiva"}
        </Badge>
      </td>
      <td className="cell-actions">
        <div className="inline-flex items-center gap-1">
          {canManage ? (
            <>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => onEdit(task)}
                title="Editar tarea"
                aria-label={`Editar ${task.title}`}
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </button>
              {task.is_active ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  onClick={() => onDeactivate(task)}
                  title="Desactivar tarea"
                  aria-label={`Desactivar ${task.title}`}
                >
                  <PowerOff
                    className="h-4 w-4 text-amber-600"
                    aria-hidden="true"
                  />
                </button>
              ) : null}
            </>
          ) : (
            <span className="text-xs text-slate-400">—</span>
          )}
        </div>
      </td>
    </tr>
  );
}

/** Fila de una ejecución diaria de tarea. */
function ExecutionRow({ execution, canManage, canComplete, onComplete, onCorrect }) {
  const item = execution;
  const hasActions = (canComplete && item.status === "PENDING") || canManage;

  return (
    <tr className={item.status === "NOT_COMPLETED" ? "bg-red-50/60" : undefined}>
      <td className="whitespace-nowrap">
        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-700">
          <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          {formatLocalTime(item.due_at) || "—"}
        </span>
        <span className="mt-0.5 block text-[10px] uppercase tracking-wide text-slate-400">
          {formatPlainDate(item.execution_date)}
        </span>
      </td>
      <td>
        <div className="min-w-[200px]">
          <p className="font-semibold text-slate-800">
            {item.task?.title || `Tarea #${item.task_id}`}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {item.task?.is_recurring ? "Rutinaria" : "Puntual"}
            {item.task?.guard?.name ? ` · ${item.task.guard.name}` : ""}
          </p>
        </div>
      </td>
      <td>
        <Badge tone="purple">
          {item.task?.company?.name || `Empresa #${item.task?.company_id ?? "?"}`}
        </Badge>
      </td>
      <td>
        <ExecutionStatusBadge status={item.status} />
      </td>
      <td className="max-w-[240px] text-xs text-slate-500">
        {item.status === "COMPLETED" ? (
          <>
            <p className="font-medium text-slate-700">
              {item.completed_by?.name || "Sin registro"}
            </p>
            <p className="mt-0.5">{formatDateTime(item.completed_at)}</p>
          </>
        ) : item.status === "NOT_COMPLETED" ? (
          <>
            <p className="font-medium text-red-700">
              {item.supervisor_note || "Sin nota de supervisión"}
            </p>
            {item.modified_by?.name ? (
              <p className="mt-0.5">Corregida por {item.modified_by.name}</p>
            ) : null}
          </>
        ) : (
          <span>Vence {formatDateTime(item.due_at)}</span>
        )}
      </td>
      <td className="cell-actions">
        <div className="inline-flex items-center gap-1">
          {canComplete && item.status === "PENDING" ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onComplete(item)}
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Completar
            </button>
          ) : null}
          {canManage ? (
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => onCorrect(item)}
              title="Corregir estado de la tarea"
              aria-label={`Corregir ${item.task?.title || "tarea"}`}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
          {hasActions ? null : (
            <span className="text-xs text-slate-400">—</span>
          )}
        </div>
      </td>
    </tr>
  );
}

export default function Tasks() {
  const { hasRole } = useAuth();
  const canManage = hasRole("ADMIN", "SUPERVISOR");
  const isGuard = hasRole("GUARD");

  const [view, setView] = useState("schedule");

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [companyFilter, setCompanyFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [companies, setCompanies] = useState([]);
  const [companiesError, setCompaniesError] = useState("");
  const [guards, setGuards] = useState([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [deactivateBusy, setDeactivateBusy] = useState(false);

  const [daily, setDaily] = useState([]);
  const [dailyDate, setDailyDate] = useState(todayIsoDate);
  const [dailyStatus, setDailyStatus] = useState("");
  const [dailyCompany, setDailyCompany] = useState("");
  const [dailyLoading, setDailyLoading] = useState(true);
  const [dailyError, setDailyError] = useState("");
  const [completeTarget, setCompleteTarget] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [correctTarget, setCorrectTarget] = useState(null);
  const [correctForm, setCorrectForm] = useState({
    status: "COMPLETED",
    supervisor_note: "",
  });
  const [correctError, setCorrectError] = useState("");

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { page, page_size: PAGE_SIZE };
      if (search) params.search = search;
      if (companyFilter) params.company_id = Number(companyFilter);
      if (activeFilter) params.is_active = activeFilter === "active";
      const data = await tasksApi.list(params);
      setItems(data.items || []);
      setTotal(data.total || 0);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [page, search, companyFilter, activeFilter]);

  const loadDaily = useCallback(async () => {
    setDailyLoading(true);
    setDailyError("");
    try {
      const params = { date: dailyDate };
      if (dailyCompany) params.company_id = Number(dailyCompany);
      if (dailyStatus) params.status = dailyStatus;
      const data = await tasksApi.daily(params);
      setDaily(Array.isArray(data) ? data : []);
    } catch (requestError) {
      setDailyError(getErrorMessage(requestError));
    } finally {
      setDailyLoading(false);
    }
  }, [dailyDate, dailyCompany, dailyStatus]);

  const loadCompanies = useCallback(async () => {
    if (!canManage) return;
    setCompaniesError("");
    try {
      const list = await companiesApi.listAll();
      setCompanies(list);
    } catch (requestError) {
      setCompaniesError(getErrorMessage(requestError));
    }
  }, [canManage]);

  const loadGuards = useCallback(async () => {
    if (!canManage) return;
    try {
      const list = await usersApi.listAll({ role: "GUARD" });
      setGuards(list);
    } catch {
      setGuards([]);
    }
  }, [canManage]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    loadDaily();
  }, [loadDaily]);

  useEffect(() => {
    loadCompanies();
  }, [loadCompanies]);

  useEffect(() => {
    loadGuards();
  }, [loadGuards]);

  useEffect(() => {
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (page > totalPages) setPage(totalPages);
  }, [page, total]);

  /** Guardias de la empresa elegida en el formulario. */
  const guardOptions = useMemo(() => {
    if (!form.company_id) return guards;
    return guards.filter((guard) =>
      (guard.companies || []).some(
        (company) => String(company.id) === form.company_id,
      ),
    );
  }, [guards, form.company_id]);

  const dailySummary = useMemo(() => {
    const counts = { PENDING: 0, COMPLETED: 0, NOT_COMPLETED: 0 };
    daily.forEach((item) => {
      if (item.status in counts) counts[item.status] += 1;
    });
    return counts;
  }, [daily]);

  function openCreate() {
    const defaultCompany =
      companies.length === 1 ? String(companies[0].id) : "";
    setEditing(null);
    setForm({ ...EMPTY_FORM, company_id: defaultCompany });
    setFormError("");
    setNotice("");
    setModalOpen(true);
  }

  function openEdit(task) {
    setEditing(task);
    setForm({
      company_id: String(task.company_id),
      guard_id: task.guard_id ? String(task.guard_id) : "",
      title: task.title,
      description: task.description || "",
      task_type: task.task_type,
      is_recurring: task.is_recurring,
      days_of_week:
        task.days_of_week && task.days_of_week.length
          ? task.days_of_week
          : DEFAULT_WEEKDAYS,
      specific_date: task.specific_date || "",
      due_time: toTimeInput(task.due_time),
      is_active: task.is_active !== false,
    });
    setFormError("");
    setNotice("");
    setModalOpen(true);
  }

  function closeModal() {
    if (saving) return;
    setModalOpen(false);
    setEditing(null);
  }

  function toggleWeekday(day) {
    setForm((current) => {
      const selected = current.days_of_week.includes(day);
      const days = selected
        ? current.days_of_week.filter((value) => value !== day)
        : [...current.days_of_week, day].sort((a, b) => a - b);
      return { ...current, days_of_week: days };
    });
  }

  function changeCompany(value) {
    setForm((current) => ({
      ...current,
      company_id: value,
      guard_id:
        current.guard_id &&
        !guards.some(
          (guard) =>
            String(guard.id) === current.guard_id &&
            (guard.companies || []).some(
              (company) => String(company.id) === value,
            ),
        )
          ? ""
          : current.guard_id,
    }));
  }

  function applySearch(event) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const title = form.title.trim();

    if (!form.company_id) {
      setFormError("Seleccione la empresa de la tarea.");
      return;
    }
    if (!title) {
      setFormError("El título de la tarea es obligatorio.");
      return;
    }
    if (form.is_recurring && form.days_of_week.length === 0) {
      setFormError("Seleccione al menos un día de la semana.");
      return;
    }
    if (!form.is_recurring && !form.specific_date) {
      setFormError("Indique la fecha de la tarea puntual.");
      return;
    }

    const payload = {
      company_id: Number(form.company_id),
      guard_id: form.guard_id ? Number(form.guard_id) : null,
      title,
      description: form.description.trim() || null,
      task_type: form.task_type,
      is_recurring: form.is_recurring,
      due_time: form.due_time ? `${form.due_time}:00` : null,
    };

    if (form.is_recurring) {
      payload.days_of_week = form.days_of_week;
      payload.specific_date = null;
    } else {
      payload.days_of_week = [];
      payload.specific_date = form.specific_date;
    }

    if (editing) {
      payload.is_active = form.is_active;
    }

    setSaving(true);
    setFormError("");
    try {
      if (editing) {
        await tasksApi.update(editing.id, payload);
        setNotice("Tarea actualizada correctamente.");
      } else {
        await tasksApi.create(payload);
        setNotice("Tarea creada correctamente.");
      }
      setModalOpen(false);
      setEditing(null);
      await Promise.all([loadTasks(), loadDaily()]);
    } catch (requestError) {
      setFormError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeactivate() {
    if (!deactivateTarget) return;
    setDeactivateBusy(true);
    setNotice("");
    try {
      await tasksApi.remove(deactivateTarget.id);
      setNotice("Tarea desactivada: ya no generará ejecuciones diarias.");
      setDeactivateTarget(null);
      await Promise.all([loadTasks(), loadDaily()]);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setDeactivateBusy(false);
    }
  }

  async function confirmComplete() {
    if (!completeTarget) return;
    setActionBusy(true);
    setDailyError("");
    setNotice("");
    try {
      await tasksApi.complete(completeTarget.id);
      setNotice("Tarea marcada como completada.");
      setCompleteTarget(null);
      await loadDaily();
    } catch (requestError) {
      setDailyError(getErrorMessage(requestError));
    } finally {
      setActionBusy(false);
    }
  }

  function openCorrection(execution) {
    setCorrectTarget(execution);
    setCorrectForm({
      status: execution.status,
      supervisor_note: execution.supervisor_note || "",
    });
    setCorrectError("");
    setNotice("");
  }

  const hasFilters = Boolean(search || companyFilter || activeFilter);

  function resetFilters() {
    setSearch("");
    setSearchInput("");
    setCompanyFilter("");
    setActiveFilter("");
    setPage(1);
  }

  function renderSchedule() {
    return (
      <div className="space-y-4">
        <ErrorAlert message={error} onRetry={loadTasks} />
        <ErrorAlert message={companiesError} onRetry={loadCompanies} />

        <div className="card overflow-hidden">
          <div className="toolbar">
            <form
              className="relative min-w-0 flex-1 sm:max-w-sm"
              onSubmit={applySearch}
            >
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Buscar por título o descripción…"
                className="input pl-9"
                aria-label="Buscar tareas"
              />
            </form>

            <div className="flex flex-wrap items-center gap-2">
              {canManage ? (
                <select
                  className="select w-auto min-w-[190px]"
                  value={companyFilter}
                  onChange={(event) => {
                    setCompanyFilter(event.target.value);
                    setPage(1);
                  }}
                  aria-label="Filtrar por empresa"
                >
                  <option value="">Todas las empresas</option>
                  {companies.map((company) => (
                    <option key={company.id} value={company.id}>
                      {company.name}
                      {company.is_active ? "" : " (inactiva)"}
                    </option>
                  ))}
                </select>
              ) : null}
              <select
                className="select w-auto min-w-[150px]"
                value={activeFilter}
                onChange={(event) => {
                  setActiveFilter(event.target.value);
                  setPage(1);
                }}
                aria-label="Filtrar por estado"
              >
                <option value="">Todos los estados</option>
                <option value="active">Solo activas</option>
                <option value="inactive">Solo inactivas</option>
              </select>
              {hasFilters ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm text-slate-500"
                  onClick={resetFilters}
                >
                  Limpiar filtros
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={loadTasks}
                disabled={loading}
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", loading && "animate-spin")}
                  aria-hidden="true"
                />
                Actualizar
              </button>
            </div>
          </div>

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Tarea</th>
                  <th>Empresa</th>
                  <th>Guardia</th>
                  <th>Programación</th>
                  <th>Tipo</th>
                  <th>Estado</th>
                  <th className="text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7}>
                      <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
                        <RefreshCw
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                        Cargando tareas…
                      </div>
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={7}>
                      <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
                        <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                          <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <p className="text-sm font-semibold text-slate-700">
                          No se encontraron tareas
                        </p>
                        <p className="max-w-md text-xs text-slate-500">
                          {canManage
                            ? "Cree la primera tarea de vigilancia para programar los controles internos."
                            : "Aún no hay tareas programadas para su empresa."}
                        </p>
                        {hasFilters ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm mt-1"
                            onClick={resetFilters}
                          >
                            Ver todas
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ) : (
                  items.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      canManage={canManage}
                      onEdit={openEdit}
                      onDeactivate={setDeactivateTarget}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            onChange={setPage}
          />
        </div>
      </div>
    );
  }

  function renderDaily() {
    return (
      <div className="space-y-4">
        <ErrorAlert message={dailyError} onRetry={loadDaily} />

        <div className="card overflow-hidden">
          <div className="toolbar flex-wrap gap-3">
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label htmlFor="daily-date" className="label">
                  Fecha
                </label>
                <input
                  id="daily-date"
                  type="date"
                  className="input w-auto"
                  value={dailyDate}
                  onChange={(event) => setDailyDate(event.target.value)}
                />
              </div>
              {companies.length > 0 ? (
                <div>
                  <label htmlFor="daily-company" className="label">
                    Empresa
                  </label>
                  <select
                    id="daily-company"
                    className="select w-auto min-w-[180px]"
                    value={dailyCompany}
                    onChange={(event) => setDailyCompany(event.target.value)}
                  >
                    <option value="">Todas las empresas</option>
                    {companies.map((company) => (
                      <option key={company.id} value={company.id}>
                        {company.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              <div>
                <label htmlFor="daily-status" className="label">
                  Estado
                </label>
                <select
                  id="daily-status"
                  className="select w-auto min-w-[150px]"
                  value={dailyStatus}
                  onChange={(event) => setDailyStatus(event.target.value)}
                >
                  <option value="">Todos</option>
                  {STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {TASK_EXECUTION_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={loadDaily}
                disabled={dailyLoading}
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", dailyLoading && "animate-spin")}
                  aria-hidden="true"
                />
                Actualizar
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="neutral">
                Pendientes {dailySummary.PENDING}
              </Badge>
              <Badge tone="success">
                Completadas {dailySummary.COMPLETED}
              </Badge>
              <Badge tone="danger">
                No completadas {dailySummary.NOT_COMPLETED}
              </Badge>
            </div>
          </div>

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Hora límite</th>
                  <th>Tarea</th>
                  <th>Empresa</th>
                  <th>Estado</th>
                  <th>Registro</th>
                  <th className="text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {dailyLoading ? (
                  <tr>
                    <td colSpan={6}>
                      <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
                        <RefreshCw
                          className="h-4 w-4 animate-spin"
                          aria-hidden="true"
                        />
                        Generando el listado del día…
                      </div>
                    </td>
                  </tr>
                ) : daily.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
                        <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                          <CalendarClock className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <p className="text-sm font-semibold text-slate-700">
                          No hay tareas programadas para esta fecha
                        </p>
                        <p className="max-w-md text-xs text-slate-500">
                          Las tareas recurrentes generan su ejecución al abrir el
                          monitoreo del día. Revise la fecha o programe una tarea
                          puntual.
                        </p>
                        {canManage ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm mt-1"
                            onClick={() => setView("schedule")}
                          >
                            Ver programación
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ) : (
                  daily.map((execution) => (
                    <ExecutionRow
                      key={execution.id}
                      execution={execution}
                      canManage={canManage}
                      canComplete={canManage || isGuard}
                      onComplete={setCompleteTarget}
                      onCorrect={openCorrection}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 text-xs text-slate-500 sm:px-5">
            <span className="inline-flex items-center gap-1.5">
              <ShieldAlert
                className="h-3.5 w-3.5 text-slate-400"
                aria-hidden="true"
              />
              Las ejecuciones pendientes vencidas se marcan como no completadas
              automáticamente.
            </span>
            <span>
              {daily.length} registro{daily.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>
      </div>
    );
  }

  async function submitCorrection(event) {
    event.preventDefault();
    if (!correctTarget) return;
    const note = correctForm.supervisor_note.trim();

    // El backend exige justificación al marcar una tarea como no completada y
    // al corregir una ejecución que ya estaba en ese estado.
    if (
      (correctTarget.status === "NOT_COMPLETED" ||
        correctForm.status === "NOT_COMPLETED") &&
      !note
    ) {
      setCorrectError(
        "Indique una nota de supervisión para corregir una tarea no completada.",
      );
      return;
    }

    setSaving(true);
    setCorrectError("");
    try {
      await tasksApi.updateExecution(correctTarget.id, {
        status: correctForm.status,
        supervisor_note: note || null,
      });
      setNotice("Estado de la tarea corregido.");
      setCorrectTarget(null);
      await loadDaily();
    } catch (requestError) {
      setCorrectError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        icon={ListChecks}
        title="Tareas de Vigilancia"
        description={
          canManage
            ? "Programe controles internos por día o fecha y verifique su cumplimiento."
            : "Consulte las tareas programadas para sus empresas y registre su cumplimiento."
        }
        actions={
          canManage ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={openCreate}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Nueva tarea
            </button>
          ) : null
        }
      />

      <Notice tone="success" onClose={() => setNotice("")}>
        {notice}
      </Notice>

      <div
        className="inline-flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-white p-1"
        role="tablist"
        aria-label="Vistas de tareas"
      >
        <button
          type="button"
          role="tab"
          aria-selected={view === "schedule"}
          onClick={() => setView("schedule")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold transition-colors",
            view === "schedule"
              ? "bg-odoo-700 text-white"
              : "text-slate-600 hover:bg-slate-100",
          )}
        >
          <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
          Programación
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === "daily"}
          onClick={() => setView("daily")}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold transition-colors",
            view === "daily"
              ? "bg-odoo-700 text-white"
              : "text-slate-600 hover:bg-slate-100",
          )}
        >
          <CalendarClock className="h-4 w-4" aria-hidden="true" />
          Cumplimiento diario
        </button>
      </div>

      {view === "schedule" ? renderSchedule() : renderDaily()}

      {completeTarget ? (
        <ConfirmDialog
          title="Completar tarea"
          description={`Confirme que «${
            completeTarget.task?.title || "la tarea"
          }» fue realizada. Se registrará su usuario y la hora actual.`}
          confirmLabel="Marcar como completada"
          tone="primary"
          busy={actionBusy}
          onConfirm={confirmComplete}
          onClose={() => {
            if (!actionBusy) setCompleteTarget(null);
          }}
        />
      ) : null}

      {deactivateTarget ? (
        <ConfirmDialog
          title="Desactivar tarea"
          description={`La tarea «${deactivateTarget.title}» dejará de generar ejecuciones diarias. Las ejecuciones ya registradas se conservan para el histórico.`}
          confirmLabel="Desactivar tarea"
          busy={deactivateBusy}
          onConfirm={confirmDeactivate}
          onClose={() => {
            if (!deactivateBusy) setDeactivateTarget(null);
          }}
        />
      ) : null}

      {modalOpen ? (
        <Modal
          icon={ListChecks}
          title={editing ? "Editar tarea" : "Nueva tarea"}
          subtitle="Defina la empresa, el responsable y la programación del control."
          onClose={closeModal}
          wide
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={closeModal}
                disabled={saving}
              >
                Cancelar
              </button>
              <button
                type="submit"
                form="task-form"
                className="btn btn-primary"
                disabled={saving}
              >
                {saving
                  ? "Guardando…"
                  : editing
                    ? "Guardar cambios"
                    : "Crear tarea"}
              </button>
            </>
          }
        >
          <form id="task-form" className="space-y-4" onSubmit={handleSubmit}>
            <ErrorAlert message={formError} />

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="task-company" className="label">
                  Empresa *
                </label>
                <select
                  id="task-company"
                  className="select"
                  required
                  disabled={saving}
                  value={form.company_id}
                  onChange={(event) => changeCompany(event.target.value)}
                >
                  <option value="">Seleccione una empresa…</option>
                  {companies.map((company) => (
                    <option key={company.id} value={company.id}>
                      {company.name}
                      {company.is_active ? "" : " (inactiva)"}
                    </option>
                  ))}
                </select>
                {companies.length === 0 && !companiesError ? (
                  <p className="mt-1 text-xs text-amber-600">
                    No hay empresas asignadas a su usuario.
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="task-guard" className="label">
                  Guardia responsable
                </label>
                <select
                  id="task-guard"
                  className="select"
                  disabled={saving}
                  value={form.guard_id}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      guard_id: event.target.value,
                    }))
                  }
                >
                  <option value="">Cualquier guardia de la empresa</option>
                  {guardOptions.map((guard) => (
                    <option key={guard.id} value={guard.id}>
                      {guard.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  Sin asignar: cualquier guardia de la empresa puede completarla.
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="task-title" className="label">
                Título *
              </label>
              <input
                id="task-title"
                type="text"
                required
                minLength={3}
                maxLength={150}
                autoFocus
                className="input"
                placeholder="Ej. Verificar puertas de acceso"
                value={form.title}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    title: event.target.value,
                  }))
                }
              />
            </div>

            <div>
              <label htmlFor="task-description" className="label">
                Descripción
              </label>
              <textarea
                id="task-description"
                rows={3}
                maxLength={2000}
                className="input min-h-[80px]"
                placeholder="Instrucciones para el guardia (opcional)"
                value={form.description}
                onChange={(event) =>
                  setForm((previous) => ({
                    ...previous,
                    description: event.target.value,
                  }))
                }
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="task-type" className="label">
                  Tipo de tarea
                </label>
                <select
                  id="task-type"
                  className="select"
                  disabled={saving}
                  value={form.task_type}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      task_type: event.target.value,
                    }))
                  }
                >
                  <option value="MANUAL">Manual</option>
                  <option value="ROUTINE">Rutinaria</option>
                </select>
              </div>
              <div>
                <label htmlFor="task-due" className="label">
                  Hora límite (UTC)
                </label>
                <input
                  id="task-due"
                  type="time"
                  className="input"
                  value={form.due_time}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      due_time: event.target.value,
                    }))
                  }
                />
                <p className="mt-1 text-xs text-slate-500">
                  Vacío = final del día (23:59). Se interpreta en UTC.
                </p>
              </div>
            </div>

            <div>
              <span className="label">Programación</span>
              <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
                <button
                  type="button"
                  aria-pressed={form.is_recurring}
                  onClick={() =>
                    setForm((previous) => ({ ...previous, is_recurring: true }))
                  }
                  className={cn(
                    "rounded px-3 py-1.5 text-xs font-semibold transition-colors",
                    form.is_recurring
                      ? "bg-odoo-700 text-white"
                      : "text-slate-600 hover:bg-slate-100",
                  )}
                >
                  Recurrente
                </button>
                <button
                  type="button"
                  aria-pressed={!form.is_recurring}
                  onClick={() =>
                    setForm((previous) => ({ ...previous, is_recurring: false }))
                  }
                  className={cn(
                    "rounded px-3 py-1.5 text-xs font-semibold transition-colors",
                    !form.is_recurring
                      ? "bg-odoo-700 text-white"
                      : "text-slate-600 hover:bg-slate-100",
                  )}
                >
                  Puntual
                </button>
              </div>
            </div>

            {form.is_recurring ? (
              <div>
                <span className="label">Días de la semana *</span>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((day) => {
                    const selected = form.days_of_week.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleWeekday(day)}
                        className={cn(
                          "rounded-md border px-3 py-1.5 text-xs font-semibold transition-colors",
                          selected
                            ? "border-odoo-700 bg-odoo-700 text-white"
                            : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50",
                        )}
                      >
                        {WEEKDAY_LABELS[day]}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {form.days_of_week
                    .map((day) => WEEKDAY_FULL_LABELS[day])
                    .join(", ") || "Ningún día seleccionado"}
                </p>
              </div>
            ) : (
              <div>
                <label htmlFor="task-date" className="label">
                  Fecha de la tarea *
                </label>
                <input
                  id="task-date"
                  type="date"
                  className="input"
                  value={form.specific_date}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      specific_date: event.target.value,
                    }))
                  }
                />
              </div>
            )}

            {editing ? (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={form.is_active}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      is_active: event.target.checked,
                    }))
                  }
                />
                Tarea activa (genera ejecuciones diarias)
              </label>
            ) : null}
          </form>
        </Modal>
      ) : null}

      {correctTarget ? (
        <Modal
          icon={ShieldAlert}
          title="Corregir cumplimiento"
          subtitle={`${correctTarget.task?.title || "Tarea"} · ${formatPlainDate(
            correctTarget.execution_date,
          )}`}
          onClose={() => {
            if (!saving) setCorrectTarget(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCorrectTarget(null)}
                disabled={saving}
              >
                Cancelar
              </button>
              <button
                type="submit"
                form="correction-form"
                className="btn btn-primary"
                disabled={saving}
              >
                {saving ? "Guardando…" : "Guardar corrección"}
              </button>
            </>
          }
        >
          <form
            id="correction-form"
            className="space-y-4"
            onSubmit={submitCorrection}
          >
            <ErrorAlert message={correctError} />

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              <p>
                <span className="font-semibold">Estado actual:</span>{" "}
                {TASK_EXECUTION_STATUS_LABELS[correctTarget.status] ||
                  correctTarget.status}
              </p>
              {correctTarget.completed_at ? (
                <p>
                  <span className="font-semibold">Completada:</span>{" "}
                  {formatLocalTime(correctTarget.completed_at)}
                </p>
              ) : null}
              {correctTarget.guard?.name ? (
                <p>
                  <span className="font-semibold">Registrada por:</span>{" "}
                  {correctTarget.guard.name}
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="correction-status" className="label">
                Nuevo estado *
              </label>
              <select
                id="correction-status"
                className="select"
                disabled={saving}
                value={correctForm.status}
                onChange={(event) =>
                  setCorrectForm({ status: event.target.value })
                }
              >
                <option value="PENDING">Pendiente</option>
                <option value="COMPLETED">Completada</option>
                <option value="NOT_COMPLETED">No completada</option>
              </select>
            </div>

            <div>
              <label htmlFor="correction-note" className="label">
                Nota de supervisión
                {correctForm.status === "NOT_COMPLETED" ||
                correctTarget.status === "NOT_COMPLETED"
                  ? " *"
                  : ""}
              </label>
              <textarea
                id="correction-note"
                rows={3}
                maxLength={2000}
                className="input min-h-[80px]"
                placeholder="Explique el motivo de la corrección"
                value={correctForm.supervisor_note}
                onChange={(event) =>
                  setCorrectForm({ supervisor_note: event.target.value })
                }
              />
              <p className="mt-1 text-xs text-slate-500">
                Obligatoria para dejar la ejecución como no completada.
              </p>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

