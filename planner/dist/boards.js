/** Los tickets privados (PRIV-1…): se guardan fuera de la carpeta que comparte el equipo y solo los ve quien los escribe. */
export const PRIVATE_KEY = 'PRIV';
export const isPrivateId = (id) => id.startsWith(PRIVATE_KEY + '-');
export function boardKey(config, issueId) {
    const prefix = issueId.split('-')[0];
    return config.boards?.some(board => board.key === prefix) ? prefix : config.key;
}
export function boardRepos(config, key) {
    const board = config.boards?.find(b => b.key === key);
    return board ? config.repos.filter(r => board.repos.includes(r.id)) : config.repos;
}
