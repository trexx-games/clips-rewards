//! Handlers por instrução. Re-export em lote (`::*`) expõe os módulos `__client_accounts_*`
//! gerados na raiz de `instructions`, exigido pelo macro `#[program]` com contas em submódulos.

pub mod create_campaign;
pub mod distribute_reward;
pub mod initialize;
pub mod register_clip;
pub mod toggle_clip;
pub mod update_views;

pub use create_campaign::*;
pub use distribute_reward::*;
pub use initialize::*;
pub use register_clip::*;
pub use toggle_clip::*;
pub use update_views::*;
