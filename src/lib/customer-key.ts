// How shop names are compared (client-safe): "Prima Rasa" and "prima  rasa"
// are the same shop.

export const cleanCustomerName = (name: string) => name.trim().replace(/\s+/g, " ").slice(0, 100);
export const customerKey = (name: string) => cleanCustomerName(name).toLowerCase();
