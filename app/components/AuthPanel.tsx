

"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabaseClient";

type Props = {
  onAuthSuccess?: () => void;
};

export default function AuthPanel({ onAuthSuccess }: Props) {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const handleAuth = async () => {
    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (error) throw error;

        if (onAuthSuccess) onAuthSuccess();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              username,
            },
          },
        });

        if (error) throw error;

        if (data.user) {
          const { error: profileError } = await supabase.from("profiles").upsert(
            {
              id: data.user.id,
              username: username,
            },
            { onConflict: "id" }
          );

          if (profileError) throw profileError;
        }

        if (data.user && !data.session) {
          setMessage("Check your email to confirm your account.");
        } else {
          if (onAuthSuccess) onAuthSuccess();
        }
      }
    } catch (err: any) {
      setError(err.message || "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    window.location.reload();
  };

  return (
    <div className="max-w-md mx-auto mt-12 p-6 rounded-2xl border border-zinc-200 bg-white shadow-sm">
      <h2 className="text-xl font-semibold mb-4">
        {isLogin ? "Sign In" : "Create Account"}
      </h2>

      {!isLogin && (
        <div className="mb-4">
          <label className="block text-sm mb-1">Username</label>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            placeholder="Choose a username"
          />
        </div>
      )}

      <div className="mb-4">
        <label className="block text-sm mb-1">Email</label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
          placeholder="you@example.com"
        />
      </div>

      <div className="mb-4">
        <label className="block text-sm mb-1">Password</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
          placeholder="Enter password"
        />
      </div>

      {error && (
        <div className="mb-4 text-sm text-red-600 bg-red-50 border border-red-200 p-2 rounded">
          {error}
        </div>
      )}

      {message && (
        <div className="mb-4 text-sm text-green-700 bg-green-50 border border-green-200 p-2 rounded">
          {message}
        </div>
      )}

      <button
        onClick={handleAuth}
        disabled={loading}
        className="w-full bg-black text-white py-2 rounded-lg text-sm font-medium disabled:opacity-50"
      >
        {loading
          ? "Processing..."
          : isLogin
          ? "Sign In"
          : "Create Account"}
      </button>

      <div className="mt-4 text-sm text-center">
        {isLogin ? (
          <>
            Don’t have an account?{" "}
            <button
              onClick={() => setIsLogin(false)}
              className="text-blue-600 hover:underline"
            >
              Sign up
            </button>
          </>
        ) : (
          <>
            Already have an account?{" "}
            <button
              onClick={() => setIsLogin(true)}
              className="text-blue-600 hover:underline"
            >
              Sign in
            </button>
          </>
        )}
      </div>

      <div className="mt-6 text-center">
        <button
          onClick={handleLogout}
          className="text-xs text-zinc-500 hover:underline"
        >
          Sign out (if logged in)
        </button>
      </div>
    </div>
  );
}
