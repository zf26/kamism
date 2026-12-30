//! 一次性邮箱（临时邮箱）域名拦截
//!
//! 背景：2026-12-11 有扫描器用 `@euploading.com`、2026-10-16 用 `@maxxspace.com`
//! 批量注册探测账号。邮箱验证挡不住它们 —— 临时邮箱能正常收信。
//!
//! 这里维护一份常见临时邮箱域名黑名单，注册时直接拒绝。
//! 只匹配**精确域名**和其子域名，避免误伤正常邮箱。

/// 常见一次性 / 临时邮箱域名
pub const DISPOSABLE_DOMAINS: &[&str] = &[
    // 已实际遇到过的
    "euploading.com",
    "maxxspace.com",
    // 国外主流临时邮箱
    "mailinator.com",
    "guerrillamail.com",
    "guerrillamail.net",
    "guerrillamail.org",
    "guerrillamail.biz",
    "sharklasers.com",
    "guerrillamailblock.com",
    "grr.la",
    "spam4.me",
    "10minutemail.com",
    "10minutemail.net",
    "10minutemail.org",
    "tempmail.com",
    "temp-mail.org",
    "temp-mail.io",
    "tempmailo.com",
    "tempr.email",
    "throwawaymail.com",
    "trashmail.com",
    "trashmail.net",
    "trashmail.de",
    "yopmail.com",
    "yopmail.fr",
    "yopmail.net",
    "cool.fr.nf",
    "jetable.org",
    "mailnesia.com",
    "maildrop.cc",
    "mailcatch.com",
    "mytemp.email",
    "mohmal.com",
    "getnada.com",
    "nada.email",
    "dispostable.com",
    "fakeinbox.com",
    "spamgourmet.com",
    "spambox.us",
    "throwam.com",
    "tmails.net",
    "tmpmail.net",
    "tmpmail.org",
    "burnermail.io",
    "emailondeck.com",
    "33mail.com",
    "anonbox.net",
    "mailbox.org.tmp",
    "inboxkitten.com",
    "mail-temp.com",
    "linshiyouxiang.net",
    "24mail.chacuo.net",
    "snapmail.cc",
    "harakirimail.com",
    "mailsac.com",
    "emailfake.com",
    "generator.email",
    "tempmailaddress.com",
    "mintemail.com",
    "email-temp.com",
    "tempinbox.com",
    "fakemail.net",
    "mvrht.net",
    "spamfree24.org",
    "wegwerfemail.de",
    "trbvm.com",
    "byom.de",
    "incognitomail.org",
    "discard.email",
    "mailforspam.com",
    "spamex.com",
    "tempail.com",
    "tempmail.plus",
    "moakt.com",
    "mailto.plus",
    "temporary-mail.net",
    "throwaway.email",
    "mail7.io",
    "emailnator.com",
    "addy.io",
    "relay.firefox.com",
    "duck.com",
];

/// 是否是一次性邮箱
pub fn is_disposable(email: &str) -> bool {
    let domain = match email.rsplit_once('@') {
        Some((_, d)) => d.trim().to_ascii_lowercase(),
        None => return false,
    };
    if domain.is_empty() {
        return false;
    }
    DISPOSABLE_DOMAINS
        .iter()
        .any(|bad| domain == *bad || domain.ends_with(&format!(".{}", bad)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_known_domains() {
        assert!(is_disposable("probe1@euploading.com"));
        assert!(is_disposable("x@maxxspace.com"));
        assert!(is_disposable("a@MAILINATOR.com"));
        assert!(is_disposable("a@sub.mailinator.com"));
    }

    #[test]
    fn allows_normal_domains() {
        assert!(!is_disposable("a@qq.com"));
        assert!(!is_disposable("a@163.com"));
        assert!(!is_disposable("a@gmail.com"));
        assert!(!is_disposable("a@euploading.com.cn")); // 相似但不同域
        assert!(!is_disposable("no-at-sign"));
    }
}
