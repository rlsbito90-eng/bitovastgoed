/** Referentiemodel voor portal-UI en toekomstige serverautorisatietests.
 * Gebruik dit nooit als enige autorisatie. De server moet actuele rechten,
 * publicatiestatus en machtigingen opnieuw uit de database ophalen.
 */
export type PortalStatus = 'in_beoordeling' | 'goedgekeurd' | 'afgewezen' | 'opgeschort' | 'ingetrokken';
export type PublicatieNiveau = 'openbaar' | 'besloten' | 'geselecteerd' | 'vertrouwelijk';
export type PublicatieStatus = 'concept' | 'gepubliceerd' | 'gepauzeerd' | 'gearchiveerd';

export interface PortalAccount {
  id: string;
  relatieId: string | null;
  status: PortalStatus;
  emailGeverifieerd: boolean;
}

export interface PublicatieToegang {
  status: PublicatieStatus;
  niveau: PublicatieNiveau;
  publicatieToegestaan: boolean;
  objectBeschikbaar: boolean;
  relatieMachtigingen: readonly string[];
  accountMachtigingen: readonly string[];
}

function isBeschikbaar(publicatie: PublicatieToegang): boolean {
  return publicatie.status === 'gepubliceerd' &&
    publicatie.publicatieToegestaan === true &&
    publicatie.objectBeschikbaar === true;
}

export function magOpenbareTeaserZien(publicatie: PublicatieToegang): boolean {
  return isBeschikbaar(publicatie) && publicatie.niveau === 'openbaar';
}

export function magPropositieZien(account: PortalAccount | null, publicatie: PublicatieToegang): boolean {
  if (!isBeschikbaar(publicatie) || !account || account.status !== 'goedgekeurd' ||
      account.emailGeverifieerd !== true || !account.relatieId || !account.id) return false;
  switch (publicatie.niveau) {
    case 'openbaar':
    case 'besloten':
      return true;
    case 'geselecteerd':
      return publicatie.relatieMachtigingen.includes(account.relatieId);
    case 'vertrouwelijk':
      return publicatie.accountMachtigingen.includes(account.id);
    default:
      return false;
  }
}
