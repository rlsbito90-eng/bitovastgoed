// An invalidation hint only: never carries CRM records, credentials or authorization.
export const BROKERAGE_DIRECTORY_CHANGED='bito:brokerage-directory-changed';
export function notifyBrokerageDirectoryChanged(){
 if(typeof window!=='undefined')window.dispatchEvent(new Event(BROKERAGE_DIRECTORY_CHANGED));
}
