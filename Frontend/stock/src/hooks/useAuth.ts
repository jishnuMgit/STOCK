import { useEffect, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL;

interface AuthUser {
  userId: string;
  userType: string;
  isSuperAdmin: boolean;
  sessionExpiresInMs?: number; // time left in the session when /auth/me answered
  sessionIdleMs?: number; // time without activity after which the session ends
}

export const useAuth = () => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const response = await fetch(`${API_URL}/auth/me`, {
          method: "GET",
          credentials: "include",
        });

        if (!response.ok) {
          setUser(null);
          return;
        }

        const data = await response.json();

        if (data.success) {
          setUser(data.data);
        } else {
          setUser(null);
        }
      } catch (error) {
        console.error("Auth check error:", error);
        setUser(null);
      } finally {
        setLoading(false);
      }
    };

    checkAuth();
  }, []);

  return {
    user,
    loading,
    isAuthenticated: !!user,
  };
};
