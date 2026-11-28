/** Alleen deze expliciet toegestane rollen geven toegang tot het CRM.
 * Externe portalaccounts worden apart geautoriseerd, nooit via user_roles.
 * Dit is een UI-grens; database- en API-autorisatie blijven verplicht.
 */
export type InterneRol = 'admin' | 'medewerker';

export function filterInterneRollen(rollen: readonly unknown[]): InterneRol[] {
  return [...new Set(rollen.filter((rol): rol is InterneRol => rol === 'admin' || rol === 'medewerker'))];
}
