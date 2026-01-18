module.exports = {
    mongoURI: process.env.MONGO_URI || 'mongodb://localhost:27017/school_proxy',
    jwtSecret: process.env.JWT_SECRET || 'a_very_strong_and_secret_key_that_should_be_in_env_vars',
    proxyPort: process.env.PROXY_PORT || 8080,
    apiPort: process.env.API_PORT || 4000,
    
    ldap: {
        enabled: true, 
        url: 'ldap://192.168.20.41:636', 
        baseDN: 'dc=vidyagyan,dc=in',             
        domain: 'vidyagyan.in'                   
    }
};
