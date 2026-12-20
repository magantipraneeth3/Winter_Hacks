import * as cdk from 'aws-cdk-lib'
import { Construct } from 'constructs'
import * as apigatewayv2 from 'aws-cdk-lib/aws-apigatewayv2'
import { HttpJwtAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers'
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations'
import * as cognito from 'aws-cdk-lib/aws-cognito'
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb'
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs'
import * as lambda from 'aws-cdk-lib/aws-lambda'
import { Duration, RemovalPolicy, Stack, CfnOutput } from 'aws-cdk-lib'
import path from 'node:path'

export class SantaBackendStack extends Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props)

    const table = new dynamodb.Table(this, 'ExchangeTable', {
      tableName: 'SantaExchanges',
      partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      removalPolicy: RemovalPolicy.RETAIN,
    })
    table.addGlobalSecondaryIndex({
      indexName: 'ByMember',
      partitionKey: { name: 'GSI1PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'GSI1SK', type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    })

    const userPool = new cognito.UserPool(this, 'SantaUserPool', {
      userPoolName: 'SecretSantaUsers',
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      standardAttributes: {
        email: { required: true, mutable: true },
        fullname: { required: true, mutable: true },
      },
      passwordPolicy: {
        minLength: 12,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: true,
        tempPasswordValidity: Duration.days(7),
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      removalPolicy: RemovalPolicy.RETAIN,
    })
    const domainPrefix = process.env.COGNITO_DOMAIN_PREFIX?.trim() || `secretsanta-${this.node.addr.toLowerCase()}`
    if (!/^[a-z0-9-]{1,63}$/.test(domainPrefix)) {
      throw new Error('COGNITO_DOMAIN_PREFIX must be 1–63 lowercase letters, numbers, or hyphens.')
    }
    const userPoolDomain = userPool.addDomain('SantaHostedUiDomain', {
      cognitoDomain: { domainPrefix },
    })
    const userPoolClient = userPool.addClient('SantaWebClient', {
      userPoolClientName: 'secret-santa-web',
      generateSecret: false,
      authFlows: { userSrp: true, userPassword: true },
      oAuth: {
        flows: { authorizationCodeGrant: true },
        scopes: [cognito.OAuthScope.OPENID, cognito.OAuthScope.EMAIL, cognito.OAuthScope.PROFILE],
        callbackUrls: this.allowedOrigins().map((origin) => `${origin}/login`),
        logoutUrls: this.allowedOrigins().map((origin) => `${origin}/login`),
      },
      supportedIdentityProviders: [
        cognito.UserPoolClientIdentityProvider.COGNITO,
        cognito.UserPoolClientIdentityProvider.GOOGLE,
      ],
      preventUserExistenceErrors: true,
      accessTokenValidity: Duration.hours(1),
      idTokenValidity: Duration.hours(1),
      refreshTokenValidity: Duration.days(30),
    })

    const handler = new nodejs.NodejsFunction(this, 'SantaApiHandler', {
      entry: path.join(__dirname, '../src/api.ts'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_22_X,
      memorySize: 512,
      timeout: Duration.seconds(30),
      environment: { TABLE_NAME: table.tableName },
      bundling: {
        minify: true,
        sourceMap: true,
        target: 'node22',
        externalModules: [],
      },
    })
    table.grantReadWriteData(handler)

    const api = new apigatewayv2.HttpApi(this, 'SantaHttpApi', {
      apiName: 'secret-santa-api',
      corsPreflight: {
        allowOrigins: this.allowedOrigins(),
        allowHeaders: ['authorization', 'content-type'],
        allowMethods: [
          apigatewayv2.CorsHttpMethod.GET,
          apigatewayv2.CorsHttpMethod.POST,
          apigatewayv2.CorsHttpMethod.PUT,
          apigatewayv2.CorsHttpMethod.PATCH,
          apigatewayv2.CorsHttpMethod.DELETE,
          apigatewayv2.CorsHttpMethod.OPTIONS,
        ],
        maxAge: Duration.hours(1),
      },
    })
    const integration = new HttpLambdaIntegration('SantaApiIntegration', handler)
    const issuer = `https://cognito-idp.${this.region}.${this.urlSuffix}/${userPool.userPoolId}`
    const authorizer = new HttpJwtAuthorizer('CognitoJwtAuthorizer', issuer, {
      jwtAudience: [userPoolClient.userPoolClientId],
    })

    api.addRoutes({ path: '/health', methods: [apigatewayv2.HttpMethod.GET], integration })
    const protectedRoutes: Array<{ path: string; methods: apigatewayv2.HttpMethod[] }> = [
      { path: '/join', methods: [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.POST] },
      { path: '/profile', methods: [apigatewayv2.HttpMethod.PATCH] },
      { path: '/exchanges', methods: [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.POST] },
      { path: '/exchanges/{id}', methods: [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.PATCH, apigatewayv2.HttpMethod.DELETE] },
      { path: '/exchanges/{id}/draw', methods: [apigatewayv2.HttpMethod.POST] },
      { path: '/exchanges/{id}/assignment', methods: [apigatewayv2.HttpMethod.GET] },
      { path: '/exchanges/{id}/assignment/reveal', methods: [apigatewayv2.HttpMethod.POST] },
      { path: '/exchanges/{id}/me', methods: [apigatewayv2.HttpMethod.PUT] },
      { path: '/exchanges/{id}/me/wishlist', methods: [apigatewayv2.HttpMethod.PUT] },
      { path: '/exchanges/{id}/leave', methods: [apigatewayv2.HttpMethod.POST] },
      { path: '/exchanges/{id}/participants/{participantId}', methods: [apigatewayv2.HttpMethod.DELETE] },
    ]
    for (const route of protectedRoutes) {
      api.addRoutes({ ...route, integration, authorizer })
    }

    new CfnOutput(this, 'ApiUrl', { value: api.apiEndpoint })
    new CfnOutput(this, 'UserPoolId', { value: userPool.userPoolId })
    new CfnOutput(this, 'UserPoolClientId', { value: userPoolClient.userPoolClientId })
    new CfnOutput(this, 'HostedUiDomain', { value: `https://${userPoolDomain.domainName}.auth.${this.region}.amazoncognito.com` })
    new CfnOutput(this, 'AwsRegion', { value: this.region })
    new CfnOutput(this, 'ExchangeTableName', { value: table.tableName })
  }

  private allowedOrigins(): string[] {
    const configured = process.env.CORS_ORIGINS?.split(',').map((value) => value.trim()).filter(Boolean)
    return configured?.length
      ? configured
      : ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:5174', 'http://127.0.0.1:5174']
  }
}
