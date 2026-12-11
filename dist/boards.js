export function boardKey(config, issueId) {
    const prefix = issueId.split('-')[0];
    return config.boards?.some(board => board.key === prefix) ? prefix : config.key;
}
export function boardRepos(config, key) {
    const board = config.boards?.find(b => b.key === key);
    return board ? config.repos.filter(r => board.repos.includes(r.id)) : config.repos;
}
