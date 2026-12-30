FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS base
WORKDIR /app

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY campaign-service/Source/Campaign.Domain/Campaign.Domain.csproj campaign-service/Source/Campaign.Domain/
COPY campaign-service/Source/Campaign.Application/Campaign.Application.csproj campaign-service/Source/Campaign.Application/
COPY campaign-service/Source/Campaign.Infrastructure/Campaign.Infrastructure.csproj campaign-service/Source/Campaign.Infrastructure/
COPY campaign-service/Source/Campaign.Api/Campaign.Api.csproj campaign-service/Source/Campaign.Api/
COPY campaign-service/Source/Campaign.Host/Campaign.Host.csproj campaign-service/Source/Campaign.Host/
RUN dotnet restore campaign-service/Source/Campaign.Host/Campaign.Host.csproj
COPY campaign-service/ campaign-service/
RUN dotnet publish campaign-service/Source/Campaign.Host/Campaign.Host.csproj -c Release --no-restore -o /app/publish

FROM base AS final
WORKDIR /app
COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "Campaign.Host.dll"]
