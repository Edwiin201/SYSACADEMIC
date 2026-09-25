import { useState } from 'react'
import Icon from './Icon'

export interface CalendarSchedule {
  id: number
  day_of_week: string
  start_time: string
  end_time: string
  subject_id: number
  teacher_name: string | null
  classroom: string | null
}

export interface CalendarAttendance {
  date: string
  status: string
}

interface Props {
  schedules: CalendarSchedule[]
  attendance?: CalendarAttendance[]
  subjects: { id: number; name: string }[]
  title?: string
  periodStart?: string
  periodEnd?: string
}

const WEEKDAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo']
const WEEKDAY_LABELS = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
const statusText: Record<string, string> = {
  presente: 'Presente', ausente: 'Ausente', tardanza: 'Tardanza',
  tarde: 'Tardanza', justificado: 'Justificado',
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export default function AcademicCalendar({ schedules, attendance = [], subjects, title = 'Calendario académico', periodStart, periodEnd }: Props) {
  const [selected, setSelected] = useState(() => new Date())
  const first = new Date(selected.getFullYear(), selected.getMonth(), 1)
  const daysInMonth = new Date(selected.getFullYear(), selected.getMonth() + 1, 0).getDate()
  const leading = (first.getDay() + 6) % 7
  const days = Array.from({ length: leading + daysInMonth }, (_, index) => index < leading ? null : new Date(first.getFullYear(), first.getMonth(), index - leading + 1))
  const selectedKey = dateKey(selected)
  const selectedWeekday = WEEKDAYS[(selected.getDay() + 6) % 7]
  const inPeriod = (key: string) => (!periodStart || key >= periodStart) && (!periodEnd || key <= periodEnd)
  const selectedClasses = inPeriod(selectedKey) ? schedules.filter((item) => item.day_of_week === selectedWeekday).sort((a, b) => a.start_time.localeCompare(b.start_time)) : []
  const selectedAttendance = attendance.filter((item) => item.date.slice(0, 10) === selectedKey)
  const monthLabel = new Intl.DateTimeFormat('es-PE', { month: 'long', year: 'numeric' }).format(selected)
  const dayLabel = new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }).format(selected)

  function shiftMonth(amount: number) {
    const next = new Date(selected.getFullYear(), selected.getMonth() + amount, 1)
    setSelected(next)
  }

  return (
    <section className="analytics-card academic-calendar">
      <header className="calendar-header">
        <div><span className="eyebrow">Planificación y seguimiento</span><h3>{title}</h3><p>Las clases indican el horario semanal; las asistencias son registros reales.</p></div>
        <div className="calendar-controls">
          <button type="button" onClick={() => shiftMonth(-1)} aria-label="Mes anterior">‹</button>
          <strong>{monthLabel}</strong>
          <button type="button" onClick={() => shiftMonth(1)} aria-label="Mes siguiente">›</button>
          <button type="button" className="calendar-today" onClick={() => setSelected(new Date())}>Hoy</button>
        </div>
      </header>
      <div className="calendar-layout">
        <div className="calendar-grid" role="grid" aria-label={monthLabel}>
          {WEEKDAY_LABELS.map((label, index) => <span className="calendar-weekday" key={index}>{label}</span>)}
          {days.map((day, index) => {
            if (!day) return <span key={`blank-${index}`} aria-hidden="true" />
            const key = dateKey(day)
            const weekday = WEEKDAYS[(day.getDay() + 6) % 7]
            const count = inPeriod(key) ? schedules.filter((item) => item.day_of_week === weekday).length : 0
            const hasAttendance = attendance.some((item) => item.date.slice(0, 10) === key)
            return <button type="button" role="gridcell" key={key} onClick={() => setSelected(day)} className={`calendar-day${key === selectedKey ? ' selected' : ''}${key === dateKey(new Date()) ? ' today' : ''}`} aria-label={`${new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'long' }).format(day)}; ${count} clases habituales${hasAttendance ? '; con asistencia registrada' : ''}`} aria-selected={key === selectedKey}>
              <span>{day.getDate()}</span><small>{count ? `${count} ${count === 1 ? 'clase' : 'clases'}` : '—'}</small><i className={hasAttendance ? 'has-attendance' : ''} />
            </button>
          })}
        </div>
        <aside className="calendar-detail">
          <span className="eyebrow">Día seleccionado</span><h4>{dayLabel}</h4>
          {selectedClasses.length ? <div className="calendar-events">{selectedClasses.map((item) => <div className="calendar-event" key={item.id}><span className="calendar-event-time">{item.start_time.slice(0, 5)}–{item.end_time.slice(0, 5)}</span><strong>{subjects.find((subject) => subject.id === item.subject_id)?.name ?? 'Clase'}</strong><small>{[item.teacher_name, item.classroom].filter(Boolean).join(' · ') || 'Horario habitual'}</small></div>)}</div> : <p className="calendar-empty">{inPeriod(selectedKey) ? 'Sin clases habituales este día.' : 'Fuera del período académico.'}</p>}
          {selectedAttendance.length > 0 && <div className="calendar-attendance"><Icon name="attendance" size={16} /><span>{selectedAttendance.length} {selectedAttendance.length === 1 ? 'asistencia registrada' : 'asistencias registradas'}</span><div>{Object.entries(statusText).filter(([status]) => selectedAttendance.some((item) => item.status === status)).map(([status, label]) => <small key={status}>{label}: {selectedAttendance.filter((item) => item.status === status).length}</small>)}</div></div>}
        </aside>
      </div>
    </section>
  )
}
