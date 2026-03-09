\set ON_ERROR_STOP on

SELECT 'CREATE DATABASE enterprise_pos_gateway'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'enterprise_pos_gateway') \gexec

SELECT 'CREATE DATABASE enterprise_pos_auth'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'enterprise_pos_auth') \gexec

SELECT 'CREATE DATABASE enterprise_pos_catalog'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'enterprise_pos_catalog') \gexec

SELECT 'CREATE DATABASE enterprise_pos_orders'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'enterprise_pos_orders') \gexec

SELECT 'CREATE DATABASE enterprise_pos_payments'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'enterprise_pos_payments') \gexec

SELECT 'CREATE DATABASE enterprise_pos_psp_simulator'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'enterprise_pos_psp_simulator') \gexec

SELECT 'CREATE DATABASE enterprise_pos_reconciliation'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'enterprise_pos_reconciliation') \gexec

SELECT 'CREATE DATABASE enterprise_pos_notifications'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'enterprise_pos_notifications') \gexec

SELECT 'CREATE DATABASE enterprise_pos_edge'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'enterprise_pos_edge') \gexec
