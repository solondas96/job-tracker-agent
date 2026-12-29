export function Problem({ error, retry }: { error: Error; retry?: () => unknown }) {
  return (
    <div className="problem" role="alert">
      <p>{error.message}</p>
      {retry ? <button type="button" className="pill" onClick={() => retry()}>Try again</button> : null}
    </div>
  )
}
