import type { ReactNode } from 'react'
import Icon, { type IconName } from './Icon'

interface PageHeaderProps {
  icon: IconName
  eyebrow: string
  title: string
  description: ReactNode
  actions?: ReactNode
}

export default function PageHeader({ icon, eyebrow, title, description, actions }: PageHeaderProps) {
  return (
    <header className="module-page-header">
      <span className="module-page-icon">
        <Icon name={icon} size={24} />
      </span>
      <div className="module-page-copy">
        <span className="module-page-eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {actions && <div className="module-page-actions">{actions}</div>}
    </header>
  )
}
