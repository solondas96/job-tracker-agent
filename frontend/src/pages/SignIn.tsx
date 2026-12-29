import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api } from '../api/client'
import { Problem } from '../components/Problem'

export function SignIn() {
  const [password, setPassword] = useState('')
  const client = useQueryClient()
  const login = useMutation({
    mutationFn: () => api.login(password),
    onSuccess: () => client.setQueryData(['session'], { signed_in: true }),
  })
  return (
    <main className="sign-in">
      <img src="/favicon.svg" alt="" width="44" height="44" />
      <h1>Job tracker</h1>
      <form onSubmit={(e) => { e.preventDefault(); login.mutate() }}>
        <input type="text" name="username" value="owner" autoComplete="username" readOnly hidden />
        <label className="field">
          Password
          <input type="password" autoComplete="current-password" required autoFocus value={password}
            onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button type="submit" className="primary large" disabled={login.isPending}>Sign in</button>
        {login.isError ? <Problem error={login.error} /> : null}
      </form>
    </main>
  )
}
