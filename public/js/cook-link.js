// Shows the "Cook recipes" link on the employee page only for people in the Cook group.
import { api } from "./common.js";

(async () => {
  try {
    const a = await api("/api/cook-recipes/access");
    if (a.allowed) document.getElementById("cookRecipesLink").hidden = false;
  } catch { /* not a cook: link stays hidden */ }
})();
