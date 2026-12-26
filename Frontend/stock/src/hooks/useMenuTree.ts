import { useMemo } from "react";
import { useMenus } from "./useMenus";
import { useAuth } from "./useAuth";
import { buildMenuTree } from "../utils/buildMenuTree";
import {
  ADMINISTRATION_NODE,
  HIDDEN_MENU_NAMES,
  MENU_PLACED_AFTER,
} from "../config/menuConfig";

export function useMenuTree() {
  const { menus, loading, error } = useMenus();

  // asked from the server session, not from localStorage
  const isSuperAdmin = useAuth().user?.isSuperAdmin === true;

  const menuTree = useMemo(() => {
    const tree = buildMenuTree(
      menus.filter((menu) => !HIDDEN_MENU_NAMES.includes(menu.fmenuname)),
      MENU_PLACED_AFTER,
    );

    // Finance > Transaction > Match

    if (isSuperAdmin) {
      tree.push(ADMINISTRATION_NODE);
    }

    return tree;
  }, [menus, isSuperAdmin]);

  return { menuTree, loading, error };
}
