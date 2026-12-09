interface ChatAttachmentProps {
  message: string
  isMine: boolean
}

interface FilePayload {
  url: string
  name: string
  type?: string | null
}

function parseFilePayload(message: string): FilePayload | null {
  try {
    const parsed = JSON.parse(message)
    if (parsed && typeof parsed.url === "string") {
      return {
        url: parsed.url,
        name: typeof parsed.name === "string" ? parsed.name : "Attachment",
        type: typeof parsed.type === "string" ? parsed.type : null,
      }
    }
  } catch {
    // message_type was "File" but the payload wasn't valid JSON — fall
    // back to rendering it as plain text below rather than crashing.
  }
  return null
}

export default function ChatAttachment({ message, isMine }: ChatAttachmentProps) {
  const file = parseFilePayload(message)
  if (!file) return <>{message}</>

  const isImage =
    (file.type && file.type.startsWith("image/")) ||
    /\.(jpe?g|png|gif|webp)$/i.test(file.url)

  if (isImage) {
    return (
      <a href={file.url} target="_blank" rel="noopener noreferrer">
        <img
          src={file.url}
          alt={file.name}
          className="max-w-[220px] max-h-[220px] rounded-lg object-cover block"
        />
      </a>
    )
  }

  return (
    <a
      href={file.url}
      target="_blank"
      rel="noopener noreferrer"
      download={file.name}
      className={`flex items-center gap-2 text-sm underline underline-offset-2 ${
        isMine ? "text-white" : "text-[#FC7844]"
      }`}
    >
      <span>📎</span>
      <span className="truncate max-w-[180px]">{file.name}</span>
    </a>
  )
}