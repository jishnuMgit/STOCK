import { useState } from "react";
import { closeTabSession, revokeSession } from "../utils/tabSession";

export const useLogout = () => {
  const [loading, setLoading] = useState(false);

  const logout = async (): Promise<boolean> => {
    try {
      setLoading(true);

      const response = await revokeSession();

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Logout failed");
      }

      // Remove frontend-only data and log out the other tabs
      closeTabSession();

      return true;
    } catch (error) {
      console.error("Logout error:", error);

      return false;
    } finally {
      setLoading(false);
    }
  };

  return {
    logout,
    loading,
  };
};
