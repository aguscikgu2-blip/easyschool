import { Construction } from 'lucide-react'

export function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="empty-state"><span className="empty-icon"><Construction size={22} /></span><div><h3>{title}</h3><p>{text}</p></div></div>
}
