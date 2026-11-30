import { type AgendaEntity } from '@/types/entity'
import { cn } from '@/util/util'

const Group = ({ task, type, className }: { task: AgendaEntity; type: 'page' | 'filter'; className?: string }) => {
  return type === 'page' ? (
    <RenderPage task={task} className={className} />
  ) : (
    <RenderFilter task={task} className={className} />
  )
}

function RenderPage({ task, className }: { task: AgendaEntity; className?: string }) {
  return (
    <>
      {task.project.isJournal ? null : (
        <div className={cn('flex items-center gap-1 text-xs text-gray-400', className)}>
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: task.project.bgColor }} />
          <span>{task.project?.originalName}</span>
        </div>
      )}
    </>
  )
}

function RenderFilter({ task, className }: { task: AgendaEntity; className?: string }) {
  return (
    <div className="flex items-center gap-2">
      {task.filters?.map((filter) => (
        <div
          key={filter.id}
          className={cn('flex items-center gap-1 rounded-full border px-1 text-xs text-gray-400', className)}
        >
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: filter.color }} />
          <span>{filter.name}</span>
        </div>
      ))}
    </div>
  )
}

export default Group
