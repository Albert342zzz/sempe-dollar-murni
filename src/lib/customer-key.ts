// How shop names are compared (client-safe): "Mawar Indah" and "mawar  indah"
// are the same shop.

export const cleanCustomerName = (name: string) => name.trim().replace(/\s+/g, " ").slice(0, 100);
export const customerKey = (name: string) => cleanCustomerName(name).toLowerCase();
